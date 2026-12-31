import { useMemo, useRef, useState } from 'react';
import { Dialog, Sheet, StockChip } from '../components/ui';
import { ackKey, canApprove, nextAckRow, splitApproved } from '../lib/acks';
import { autoPlace, type AutoResult } from '../lib/auto';
import { mealText } from '../lib/copy';
import { dayChecks, newIngredientsOn, worstLevel, type Alert, type Ctx } from '../lib/checks';
import { addDays, labelMD, parseDate, shortMD, today, weekDays, weekStart, DOW } from '../lib/dates';
import { newId } from '../lib/ids';
import { amountLabel, isTrue, mealNutrition, mealsPerDay, menusOf, stockIngredients } from '../lib/model';
import { stageSuggestions, unrecordedMeals } from '../lib/record';
import { parseStages, stagesEnabled } from '../lib/rules';
import { store, useStore } from '../lib/store';
import type { Menu, Slot } from '../lib/types';
import { SLOTS } from '../lib/types';
import { useCtx } from '../lib/useCtx';
import { AiPrompt } from './AiPrompt';
import { EatenBulkSheet, EatenSheet } from './EatenSheet';
import { SlotSheet } from './SlotSheet';

const MARK: Record<string, { mark: string; cls: string }> = {
  err: { mark: '×', cls: 'dot-err' },
  warn: { mark: '!', cls: 'dot-warn' },
  info: { mark: '○', cls: 'dot-ok' },
};

export function dayMark(ctx: Ctx, nfd: Map<string, string>, date: string): { mark: string; cls: string; alerts: Alert[] } {
  if (!ctx.data.menus.some((m) => m.date === date)) return { mark: '', cls: '', alerts: [] };
  // 承認済みの警告は印・件数に数えない
  const alerts = splitApproved(ctx.data, date, dayChecks(ctx, date, nfd)).open;
  const w = worstLevel(alerts);
  return { ...(w ? MARK[w] : { mark: '○', cls: 'dot-ok' }), alerts };
}

export function MenuDay({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const { ctx, nfd } = useCtx();
  const data = ctx.data;
  const [slotTarget, setSlotTarget] = useState<{ meal: number; slot: Slot } | null>(null);

  /** その回の献立を文字でコピー（LINE で確認する用） */
  async function copyMeal(meal: number) {
    const text = mealText(data, date, meal);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // クリップボード API が使えないときの予備
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) {
        store.toast('コピーできませんでした');
        return;
      }
    }
    store.toast(`${meal}回目の献立をコピーしました`);
  }
  const [chipTarget, setChipTarget] = useState<Menu | null>(null);
  const [eatTarget, setEatTarget] = useState<number | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [countChange, setCountChange] = useState<number | null>(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [auto, setAuto] = useState<AutoResult | null>(null);

  const ws = weekStart(date);
  const days = weekDays(ws);
  const n = mealsPerDay(data, date);
  const t = today();
  const allAlerts = useMemo(() => dayChecks(ctx, date, nfd), [ctx, nfd, date]);
  const { open: alerts, approved } = useMemo(() => splitApproved(data, date, allAlerts), [data, date, allAlerts]);
  const news = useMemo(() => newIngredientsOn(ctx, date, nfd), [ctx, nfd, date]);
  const suggestions = useMemo(() => stageSuggestions(ctx), [ctx]);
  const unrecorded = useMemo(() => unrecordedMeals(ctx, t), [ctx, t]);

  /** 1日チェックの警告を承認する／承認を取り消す */
  function approve(a: Alert, on: boolean) {
    const row = nextAckRow(data, date, a.msg, on, allAlerts);
    if (row) store.upsert('settings', row);
    else store.remove('settings', ackKey(date));
  }

  function go(d: string) {
    setDate(d);
    void store.ensureMenus(d);
  }

  /** 週の移動：▶は翌週の月曜、◀は前週の日曜を選ぶ（月曜で◀なら前日、日曜で▶なら翌日） */
  // 横スワイプで日を移動：左スワイプ（指を左へ）→翌日、右スワイプ（指を右へ）→前日
  const touch = useRef<{ x: number; y: number; t: number } | null>(null);
  function onTouchStart(e: React.TouchEvent) {
    const p = e.touches[0];
    const el = e.target as HTMLElement;
    // シート・ダイアログの中、横スクロールする所、画面の端（ブラウザの戻る操作）では反応しない
    if (e.touches.length !== 1 || el.closest('.sheet, .dialog, .dim, .weekstrip, input, textarea')
      || p.clientX < 24 || p.clientX > window.innerWidth - 24) {
      touch.current = null;
      return;
    }
    touch.current = { x: p.clientX, y: p.clientY, t: Date.now() };
  }
  function onTouchEnd(e: React.TouchEvent) {
    const s0 = touch.current;
    touch.current = null;
    if (!s0) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - s0.x;
    const dy = p.clientY - s0.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - s0.t > 800) return;
    go(addDays(date, dx < 0 ? 1 : -1));
  }

  function goWeek(delta: number) {
    go(delta > 0 ? addDays(ws, 7) : addDays(ws, -1));
  }

  function applyCount(count: number) {
    const same = data.meal_counts.find((m) => m.start_date === date);
    store.upsert('meal_counts', {
      id: same?.id ?? newId('mc'), start_date: date, meals_per_day: String(count), note: same?.note ?? '',
      updated_at: same?.updated_at ?? '', updated_by: same?.updated_by ?? '',
    });
    setCountChange(null);
  }

  function applyAuto(r: AutoResult) {
    r.removes.forEach((m) => store.remove('menus', m.id));
    r.adds.forEach((m) => store.upsert('menus', m));
    setAuto(null);
    store.toast(`${r.adds.length}件を配置しました`);
  }

  const y = parseDate(ws).getFullYear();

  return (
    <div className="content" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
      <div className="daynav">
        <button className="arrow" aria-label="前の週" onClick={() => goWeek(-7)}>◀</button>
        <b>{y}/{shortMD(ws)}〜{shortMD(addDays(ws, 6))}</b>
        <button className="arrow" aria-label="次の週" onClick={() => goWeek(7)}>▶</button>
      </div>
      <div className="weekstrip">
        {days.map((d) => {
          const dm = dayMark(ctx, nfd, d);
          return (
            <button key={d} className={`${d === date ? 'sel' : ''} ${d === t ? 'today' : ''}`} onClick={() => go(d)}>
              {DOW[parseDate(d).getDay()]}
              <b>{parseDate(d).getDate()}</b>
              <i className={d === date ? '' : dm.cls}>{dm.mark}</i>
            </button>
          );
        })}
      </div>
      <div className="daynav" style={{ margin: '6px 0 8px' }}>
        <b>
          {labelMD(date)}
          {date === t
            ? <span className="muted">　今日</span>
            : <button className="today-btn" onClick={() => go(t)}>今日に戻る</button>}
        </b>
        <button className="meals-btn" aria-label="食事回数を変更" onClick={() => setCountChange(n)}>{n}回食 ▾</button>
      </div>

      {unrecorded.length > 0 && (
        <div className="alerts" style={{ marginBottom: 8 }}>
          <div className="a-warn ack-row">
            <span>未記録の回が{unrecorded.length}件あります（在庫はまだ減らしていません）</span>
            <button className="ack-btn" onClick={() => setBulkOpen(true)}>まとめて記録</button>
          </div>
        </div>
      )}

      {suggestions.length > 0 && (
        <div className="alerts" style={{ marginBottom: 8 }}>
          {suggestions.map((s) => (
            <div className="a-info" key={s.ing.id} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ flex: 1 }}>「{s.ing.name}」は「{s.current}」を{s.done}回クリア。次は「{s.next}」に進めますか？</span>
              <button className="btn btn-blue" style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => store.upsert('ingredients', { ...s.ing, stage_index: String((Number(s.ing.stage_index) || 0) + 1) })}>
                進める
              </button>
            </div>
          ))}
        </div>
      )}

      {Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
        const ms = menusOf(data, date, meal);
        const set = mealNutrition(ms.filter((m) => m.eaten !== 'skipped'), ctx.stocks, ctx.ings);
        const recorded = ms.length > 0 && ms.every((m) => m.eaten !== 'planned');
        return (
          <div className="meal" key={meal}>
            <div className="meal-h">
              <b>{meal}回目</b>
              {ms.length > 0 && (
                <button className="copybtn" aria-label={`${meal}回目の献立をコピー`} onClick={() => void copyMeal(meal)}>📋</button>
              )}
              {ms.length > 0 && (
                <span className="judge">
                  <span className={set.has('carb') ? 'j-ok' : 'j-ng'}>炭{set.has('carb') ? '○' : '×'}</span>
                  <span className={set.has('protein') ? 'j-ok' : 'j-ng'}>た{set.has('protein') ? '○' : '×'}</span>
                  <span className={set.has('vitamin') ? 'j-ok' : 'j-ng'}>ビ{set.has('vitamin') ? '○' : '×'}</span>
                </span>
              )}
              {ms.length > 0 && date <= t && (
                <button className={`eatbtn${recorded ? ' done' : ''}`} onClick={() => setEatTarget(meal)}>
                  {recorded ? '記録済み' : '食べた？'}
                </button>
              )}
            </div>
            {SLOTS.map((s) => {
              const items = ms.filter((x) => x.slot === s.key);
              return (
                <div className="row" key={s.key}>
                  <span className="lbl">{s.label}</span>
                  <span className="chips">
                    {items.length === 0 && <span className="empty">未設定</span>}
                    {items.map((it) => {
                      const st = ctx.stocks.get(it.stock_id);
                      if (!st) return <span key={it.id} className="chip" style={{ background: '#eee' }}>（削除されたストック）</span>;
                      const isNew = stockIngredients(st, ctx.ings).some((i) => news.has(i.id));
                      return (
                        <StockChip key={it.id} stock={st} ings={ctx.ings} qty={Number(it.qty) || 1} isNew={isNew}
                          auto={it.source === 'auto'} locked={isTrue(it.locked)} eaten={it.eaten}
                          onClick={() => setChipTarget(it)} />
                      );
                    })}
                  </span>
                  <button className="add" aria-label={`${meal}回目 ${s.label}に追加`} onClick={() => setSlotTarget({ meal, slot: s.key })}>+</button>
                </div>
              );
            })}
          </div>
        );
      })}

      {menusOf(data, date).length > 0 && (
        <div className="daysum">
          <h3>{shortMD(date)} の1日チェック</h3>
          {alerts.length === 0 ? (
            <div className="alerts"><div className="a-info">○ 問題ありません{approved.length > 0 && '（承認済みを除く）'}</div></div>
          ) : (
            <div className="alerts">
              {alerts.map((a, i) => (
                <div key={i} className={`ack-row ${a.level === 'err' ? 'a-err' : a.level === 'warn' ? 'a-warn' : 'a-info'}`}>
                  <span>{a.level === 'err' ? '× ' : a.level === 'warn' ? '! ' : 'i '}{a.msg}</span>
                  {canApprove(a) && <button className="ack-btn" onClick={() => approve(a, true)}>承認</button>}
                </div>
              ))}
            </div>
          )}
          {approved.length > 0 && (
            <div className="alerts acked">
              <div className="ack-h">承認済み（問題ないと確認したもの）</div>
              {approved.map((a, i) => (
                <div key={i} className="ack-row a-done">
                  <span>✓ {a.msg}</span>
                  <button className="ack-btn" onClick={() => approve(a, false)}>戻す</button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="btnrow" style={{ marginTop: 4 }}>
        <button className="btn btn-blue" onClick={() => setAuto(autoPlace(data, ws, t))}>✨ 今週の定期食材を自動配置</button>
      </div>
      <p className="muted center" style={{ marginTop: 8 }}>カードをタップすると量の変更・固定・削除ができます</p>
      <p className="center" style={{ marginTop: 18 }}>
        <button className="ai-link" onClick={() => setAiOpen(true)}>AI に献立を相談する文章を作る</button>
      </p>

      {slotTarget && <SlotSheet date={date} meal={slotTarget.meal} slot={slotTarget.slot} onClose={() => setSlotTarget(null)} />}
      {chipTarget && <ChipSheet menu={chipTarget} onClose={() => setChipTarget(null)} />}
      {eatTarget && <EatenSheet date={date} meal={eatTarget} onClose={() => setEatTarget(null)} />}
      {bulkOpen && <EatenBulkSheet onClose={() => setBulkOpen(false)} />}
      {aiOpen && <AiPrompt date={date} onClose={() => setAiOpen(false)} />}
      {auto && <AutoDialog result={auto} ws={ws} onApply={() => applyAuto(auto)} onClose={() => setAuto(null)} />}
      {countChange && (
        <Dialog onClose={() => setCountChange(null)}>
          <h2>食事回数の変更</h2>
          <p>{labelMD(date)} 以降の回数（今は <b>{n}回食</b>）</p>
          <div className="radio" style={{ marginTop: 10 }}>
            {[1, 2, 3].map((c) => (
              <button key={c} className={c === countChange ? 'on' : ''} onClick={() => setCountChange(c)}>{c}回食</button>
            ))}
          </div>
          <p className="muted" style={{ marginTop: 8 }}>この日より前の献立はそのまま。履歴は設定画面で確認・削除できます。</p>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setCountChange(null)}>やめる</button>
            <button className="btn btn-pri" disabled={countChange === n} onClick={() => applyCount(countChange)}>変更する</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function AutoDialog({ result, ws, onApply, onClose }: { result: AutoResult; ws: string; onApply: () => void; onClose: () => void }) {
  return (
    <Dialog onClose={onClose}>
      <h2>自動配置（{shortMD(ws)}〜{shortMD(addDays(ws, 6))}）</h2>
      <div style={{ maxHeight: '55dvh', overflowY: 'auto' }}>
        <table className="tbl">
          <thead><tr><th>食材</th><th>配置</th><th>メモ</th></tr></thead>
          <tbody>
            {result.reports.map((r) => (
              <tr key={r.rule.allergen}>
                <td><span className="tag t-alg">{r.rule.label}</span><br /><span className="muted">週{r.rule.per_week}回</span></td>
                <td>
                  {r.existing.length > 0 && <div className="muted">入力済み：{r.existing.map((d) => DOW[parseDate(d).getDay()]).join('・')}</div>}
                  {r.placed.map((p) => (
                    <div key={p.date}>{DOW[parseDate(p.date).getDay()]} {p.meal}回目 {p.slot}<br /><span className="muted">{p.stock}</span></div>
                  ))}
                  {r.placed.length === 0 && r.existing.length === 0 && <span className="muted">なし</span>}
                </td>
                <td>
                  {r.shortfall > 0 && <span className="neg">あと{r.shortfall}回不足<br /></span>}
                  <span className="muted">{r.notes.join(' / ')}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.removes.length > 0 && <p className="muted" style={{ marginTop: 6 }}>※ 前回自動で入れた {result.removes.length} 件は置き直します（手入力・固定は残します）</p>}
      <div className="btnrow">
        <button className="btn btn-sec" onClick={onClose}>やめる</button>
        <button className="btn btn-pri" disabled={result.adds.length === 0 && result.removes.length === 0} onClick={onApply}>
          適用する（{result.adds.length}件）
        </button>
      </div>
    </Dialog>
  );
}

function ChipSheet({ menu, onClose }: { menu: Menu; onClose: () => void }) {
  const { ctx } = useCtx();
  const data = useStore((s) => s.data);
  const stock = data.stocks.find((s) => s.id === menu.stock_id);
  const [qty, setQty] = useState(Number(menu.qty) || 1);
  const [locked, setLocked] = useState(isTrue(menu.locked));
  const slotLabel = SLOTS.find((s) => s.key === menu.slot)?.label;
  const stageIng = stock && stagesEnabled(data) ? stockIngredients(stock, ctx.ings).find((i) => parseStages(i.stages).length) : undefined;
  const stages = stageIng ? parseStages(stageIng.stages) : [];
  const [stage, setStage] = useState(menu.stage_index);

  function save() {
    store.upsert('menus', { ...menu, qty: String(qty), locked: locked ? 'TRUE' : 'FALSE', stage_index: stage });
    onClose();
  }
  function del() {
    store.remove('menus', menu.id);
    onClose();
  }

  return (
    <Sheet onClose={onClose}>
      <h2>{labelMD(menu.date)} {menu.meal_no}回目・{slotLabel}</h2>
      <p style={{ fontSize: 15, marginBottom: 10 }}>
        {stock?.name ?? '（削除されたストック）'} {menu.source === 'auto' && <span className="tag t-auto">自動</span>}
      </p>
      {stock && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          量
          <span className="stepper">
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span>{amountLabel(stock, qty)}</span>
            <button onClick={() => setQty(qty + 1)}>＋</button>
          </span>
        </div>
      )}
      {stages.length > 0 && (
        <div className="form" style={{ marginBottom: 10 }}>
          <label className="lb" htmlFor="stg">段階（{stageIng!.name}・今は「{stages[Number(stageIng!.stage_index) || 0]}」）</label>
          <select id="stg" className="in" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">指定なし</option>
            {stages.map((s, i) => <option key={i} value={String(i)}>{i + 1}. {s}</option>)}
          </select>
        </div>
      )}
      <div className="radio">
        <button className={locked ? 'on' : ''} onClick={() => setLocked(!locked)}>
          {locked ? '固定中（自動配置で動かさない）' : '固定する（自動配置で動かさない）'}
        </button>
      </div>
      <div className="btnrow">
        <button className="btn btn-danger" onClick={del}>献立から外す</button>
        <button className="btn btn-pri" onClick={save}>OK</button>
      </div>
    </Sheet>
  );
}
