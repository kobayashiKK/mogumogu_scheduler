import { useMemo, useState } from 'react';
import { NutritionSwatch, Sheet, Tags } from '../components/ui';
import { labelMD } from '../lib/dates';
import { newId } from '../lib/ids';
import {
  amountLabel, ingredientMap, isTrue, madeInfo, plannedCount, staleDays, stockIngredients, stockNutritions,
} from '../lib/model';
import { store, useStore } from '../lib/store';
import type { Nutrition, Slot, Stock } from '../lib/types';
import { KIND_LABEL, SLOTS } from '../lib/types';
import { useNav } from '../lib/nav';
import { stageFor } from '../lib/auto';
import { dayChecks, makeCtx, newFoodDates, type Alert } from '../lib/checks';
import type { AllData, Menu } from '../lib/types';

const isActive = (s: Stock) => isTrue(s.active) || s.active === '';
const rank = (s: Stock) => (!isActive(s) ? 2 : (Number(s.quantity) || 0) <= 0 ? 1 : 0);

const SHORT: Record<string, string> = {
  dup: '重複', new_day: '曜日NG', new_count: '新食材2品', ng: 'NG食材', solo: '単体NG', dislike: '苦手', new_meal: '新食材',
};

/** ストックを追加したときに新しく出るチェック結果 */
function addedAlerts(data: AllData, date: string, meal: number, slot: Slot, stockId: string): Alert[] {
  const trial: Menu = {
    id: '__trial', date, meal_no: String(meal), slot, stock_id: stockId, qty: '1', stage_index: '', source: 'manual',
    locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: '', updated_by: '',
  };
  const c0 = makeCtx(data);
  const c1 = makeCtx({ ...data, menus: [...data.menus, trial] });
  const before = new Set(dayChecks(c0, date, newFoodDates(c0)).map((a) => a.msg));
  return dayChecks(c1, date, newFoodDates(c1)).filter((a) => !before.has(a.msg) && !['stock', 'nutrition', 'iron'].includes(a.code));
}

export function SlotSheet({ date, meal, slot, onClose }: { date: string; meal: number; slot: Slot; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const ings = useMemo(() => ingredientMap(data), [data]);
  const [onlySlot, setOnlySlot] = useState(true);
  const [nut, setNut] = useState<Nutrition | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const [showInactive, setShowInactive] = useState(false);
  const stale = staleDays(data);
  const slotLabel = SLOTS.find((s) => s.key === slot)!.label;

  const current = data.menus.filter((m) => m.date === date && Number(m.meal_no) === meal && m.slot === slot);

  const list = useMemo(() => {
    return data.stocks
      .filter((s) => showInactive || isActive(s))
      .filter((s) => !onlySlot || !s.slots || s.slots.split(',').includes(slot))
      .filter((s) => !nut || stockNutritions(s, ings).includes(nut))
      .filter((s) => {
        if (!q.trim()) return true;
        const hay = s.name + stockIngredients(s, ings).map((i) => i.name).join(' ');
        return hay.includes(q.trim());
      })
      // 在庫ありを先に、その中で作成日が古い順。在庫切れ・使い切りは後ろ
      .sort((a, b) => rank(a) - rank(b) || (a.made_date || '9999').localeCompare(b.made_date || '9999'));
  }, [data.stocks, ings, onlySlot, nut, q, slot, showInactive]);

  // 検索・フィルターで一覧から外れたら選択も外す
  const sel = list.find((s) => s.id === selected);
  const hints = useMemo(() => {
    const m = new Map<string, Alert[]>();
    for (const s of list) m.set(s.id, addedAlerts(data, date, meal, slot, s.id));
    return m;
  }, [list, data, date, meal, slot]);
  const nfd = useMemo(() => newFoodDates(makeCtx(data)), [data]);
  const isNewFor = (stockId: string) => {
    const st = data.stocks.find((x) => x.id === stockId);
    if (!st) return false;
    return stockIngredients(st, ings).some((i) => (i.status === 'untried' || !i.status) && (!nfd.get(i.id) || nfd.get(i.id)! >= date));
  };

  /** 名前だけの仮ストックを作って、そのまま予定に入れる（在庫0＝作るものリストに出る） */
  function addDraft() {
    const name = q.trim();
    if (!name) return;
    const stock: Stock = {
      id: newId('stk'), name, kind: 'homemade', ingredient_ids: '', slots: slot, amount: '', unit: 'g', quantity: '0',
      made_date: '', stage_index: '', active: 'TRUE', note: '', updated_at: '', updated_by: '',
    };
    store.upsert('stocks', stock);
    store.upsert('menus', {
      id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: stock.id, qty: '1',
      stage_index: '', source: 'manual', locked: 'FALSE', eaten: 'planned',
      reaction: '', note: '', updated_at: '', updated_by: '',
    });
    store.toast(`仮ストック「${name}」を入れました。あとでストック画面から食材を登録してください`);
    onClose();
  }

  function add() {
    if (!sel) return;
    // 使い切りのストックを予定に入れたら「作る予定」として一覧に戻す（在庫0のまま）
    if (!isActive(sel)) store.upsert('stocks', { ...sel, active: 'TRUE', quantity: '0' });
    store.upsert('menus', {
      id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: sel.id, qty: String(qty),
      stage_index: stageFor(sel, ings), source: 'manual', locked: 'FALSE', eaten: 'planned',
      reaction: '', note: '', updated_at: '', updated_by: '',
    });
    onClose();
  }

  return (
    <Sheet onClose={onClose}>
      <h2>{labelMD(date)} {meal}回目・{slotLabel}</h2>
      <div className="muted">
        現在：{current.length ? current.map((c) => data.stocks.find((s) => s.id === c.stock_id)?.name ?? '?').join('、') : 'なし'}
      </div>
      <input className="search" placeholder="ストック名・食材名で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        <button className={onlySlot ? 'on' : ''} onClick={() => setOnlySlot(true)}>{slotLabel}向け</button>
        <button className={!onlySlot ? 'on' : ''} onClick={() => setOnlySlot(false)}>すべて</button>
        {(['protein', 'carb', 'vitamin'] as Nutrition[]).map((n) => (
          <button key={n} className={nut === n ? 'on' : ''} onClick={() => setNut(nut === n ? null : n)}>
            {{ protein: '赤', carb: '黄', vitamin: '緑' }[n]}
          </button>
        ))}
        <button className={showInactive ? 'on' : ''} onClick={() => setShowInactive(!showInactive)}>使い切った物も</button>
      </div>
      <div className="list">
        {list.length === 0 && <p className="muted center" style={{ padding: 16 }}>該当するストックがありません</p>}
        {q.trim() && !data.stocks.some((s) => s.name === q.trim()) && (
          <button className="draft-add" onClick={addDraft}>
            ＋「{q.trim()}」を<b>仮ストック</b>で入れる
            <br /><small className="muted">名前だけ先に決めて予定に入れ、食材はあとで登録します</small>
          </button>
        )}
        {list.map((s) => {
          const stockQty = Number(s.quantity) || 0;
          const remain = stockQty - plannedCount(data, s.id);
          const mi = madeInfo(s, stale);
          const out = stockQty <= 0;
          const inactive = !isActive(s);
          return (
            <button
              key={s.id}
              className={`it${out ? ' out' : ''}${selected === s.id ? ' sel' : ''}`}
              onClick={() => { setSelected(s.id); setQty(1); }}
            >
              <NutritionSwatch nuts={stockNutritions(s, ings)} />
              <span className="nm">
                {s.name} <Tags stock={s} ings={ings} isNew={isNewFor(s.id)} />
                <small>{KIND_LABEL[s.kind] ?? s.kind} · {amountLabel(s)} · {mi.label}</small>
              </span>
              <span className="st">
                {inactive ? '使い切り' : out ? '在庫切れ' : `在庫${stockQty}`}
                <br /><span className={remain < 0 ? 'neg' : ''}>{out ? '作る予定に' : `残${remain}`}</span>
                {mi.old && <><br /><span className="old">古い</span></>}
                {(hints.get(s.id) ?? []).filter((a) => SHORT[a.code]).slice(0, 2).map((a) => (
                  <span key={a.code}><br /><span className={a.level === 'err' ? 'neg' : 'old'}>{a.level === 'err' ? '×' : '!'}{SHORT[a.code]}</span></span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="sheet-foot">
        {sel && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {sel.name} を
            <span className="stepper">
              <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
              <span>{amountLabel(sel, qty)}</span>
              <button onClick={() => setQty(qty + 1)}>＋</button>
            </span>
            {(Number(sel.quantity) || 0) - plannedCount(data, sel.id) < qty && (
              <div className="muted" style={{ width: '100%' }}>
                在庫が足りない分は「作る予定」になります（ストック画面の「作るものリスト」に出ます）
              </div>
            )}
          </div>
        )}
        {sel && (
          <div className="alerts">
            {(hints.get(sel.id) ?? []).length === 0
              ? <div className="a-info">i 追加しても新しい警告はありません</div>
              : (hints.get(sel.id) ?? []).map((a, i) => (
                <div key={i} className={a.level === 'err' ? 'a-err' : a.level === 'warn' ? 'a-warn' : 'a-info'}>
                  {a.level === 'err' ? '× ' : '! '}{a.msg}
                </div>
              ))}
          </div>
        )}
        <div className="btnrow">
          <button className="btn btn-sec" onClick={() => { onClose(); nav.go({ tab: 'stocks', edit: 'new', name: q.trim() }); }}>＋ストック登録</button>
          <button className="btn btn-pri" disabled={!sel} onClick={add}>追加する</button>
        </div>
      </div>
    </Sheet>
  );
}
