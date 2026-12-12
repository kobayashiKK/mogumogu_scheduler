import { useMemo, useState } from 'react';
import { IngredientPill, NutritionSwatch, Sheet, Tags } from '../components/ui';
import { labelMD } from '../lib/dates';
import { newId } from '../lib/ids';
import {
  amountLabel, ingredientMap, isTrue, madeInfo, plannedCount, plannedUntil, staleDays, stockIngredients, stockNutritions,
} from '../lib/model';
import { store, useStore } from '../lib/store';
import type { Nutrition, Slot, Stock } from '../lib/types';
import { KIND_LABEL, SLOTS } from '../lib/types';
import { useNav } from '../lib/nav';
import { IngredientPicker } from './Stocks';
import { stageFor } from '../lib/auto';
import { addedAlerts, makeCtx, newFoodDates, type Alert } from '../lib/checks';

const isActive = (s: Stock) => isTrue(s.active) || s.active === '';
const rank = (s: Stock) => (!isActive(s) ? 2 : (Number(s.quantity) || 0) <= 0 ? 1 : 0);

const SHORT: Record<string, string> = {
  dup: '重複', new_day: '曜日NG', new_count: '新食材2品', ng: 'NG食材', solo: '単体NG', dislike: '苦手', new_meal: '新食材',
};

/** 2つの文字列に共通する一番長い部分の文字数（「ささみ煮」と「鶏ささみ」→ 3） */
function commonLen(a: string, b: string): number {
  let best = 0;
  for (let i = 0; i < a.length; i++) {
    for (let j = i + best + 1; j <= a.length; j++) {
      if (b.includes(a.slice(i, j))) best = j - i;
      else break;
    }
  }
  return best;
}


export function SlotSheet({ date, meal, slot, onClose }: { date: string; meal: number; slot: Slot; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const ings = useMemo(() => ingredientMap(data), [data]);
  const [onlySlot, setOnlySlot] = useState(true);
  const [nut, setNut] = useState<Nutrition | null>(null);
  const [q, setQ] = useState('');
  // 複数選べる（どれも1個ずつ入れる）。検索で一覧から外れても選択は残す
  const [selected, setSelected] = useState<string[]>([]);
  const toggle = (id: string) => setSelected(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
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

  const sels = selected.map((id) => data.stocks.find((s) => s.id === id)).filter((s): s is Stock => !!s);
  // 一覧の印は、ほかに選んであるものを入れた状態から、そのストックを足したときの警告
  const hints = useMemo(() => {
    const m = new Map<string, Alert[]>();
    for (const s of list) m.set(s.id, addedAlerts(data, date, meal, slot, [s.id], selected.filter((x) => x !== s.id)));
    return m;
  }, [list, data, date, meal, slot, selected]);
  // 選んだものをまとめて入れたときの警告
  const selAlerts = useMemo(() => addedAlerts(data, date, meal, slot, selected), [data, date, meal, slot, selected]);
  const short = sels.filter((s) => (Number(s.quantity) || 0) - plannedUntil(data, s.id, date) < 1);
  const nfd = useMemo(() => newFoodDates(makeCtx(data)), [data]);
  const isNewFor = (stockOrId: string | Stock) => {
    const st = typeof stockOrId === 'string' ? data.stocks.find((x) => x.id === stockOrId) : stockOrId;
    if (!st) return false;
    return stockIngredients(st, ings).some((i) => (i.status === 'untried' || !i.status) && (!nfd.get(i.id) || nfd.get(i.id)! >= date));
  };

  // 作る予定のストック：検索した名前に含まれる食材を候補に出す（名前に食材名がまるごと入っていれば最初から選択）
  const [pickOverride, setPickOverride] = useState<Record<string, boolean>>({});
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [picker, setPicker] = useState(false);
  const draftCands = useMemo(() => {
    const name = q.trim();
    if (!name) return [];
    return [...ings.values()]
      .filter((i) => i.name && (name.includes(i.name) || i.name.includes(name) || commonLen(name, i.name) >= 3))
      .sort((a, b) => b.name.length - a.name.length)
      .slice(0, 8);
  }, [ings, q]);
  const draftPicked = [
    ...draftCands.filter((i) => pickOverride[i.id] ?? q.trim().includes(i.name)),
    ...extraIds.filter((id) => !draftCands.some((c) => c.id === id)).map((id) => ings.get(id)).filter((i) => !!i),
  ];
  /** 食材ピッカーで選び直した結果を、候補の選択と追加分に振り分ける */
  function setDraftIds(v: string) {
    const ids = v ? v.split(',') : [];
    setPickOverride(Object.fromEntries(draftCands.map((c) => [c.id, ids.includes(c.id)])));
    setExtraIds(ids.filter((id) => !draftCands.some((c) => c.id === id)));
  }
  const draftStock: Stock = {
    id: '__draft', name: q.trim(), kind: 'homemade', ingredient_ids: draftPicked.map((i) => i.id).join(','), slots: slot,
    amount: '', unit: 'g', quantity: '0', made_date: '', stage_index: '', active: 'TRUE', note: '', updated_at: '', updated_by: '', batches: '',
  };
  const draftAlerts = useMemo(
    () => (draftStock.ingredient_ids ? addedAlerts({ ...data, stocks: [...data.stocks, draftStock] }, date, meal, slot, ['__draft']) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, date, meal, slot, draftStock.ingredient_ids],
  );

  /** 作る予定のストックを作って、そのまま予定に入れる（在庫0＝作るものリストに出る）。食材なしなら仮ストック */
  function addDraft() {
    const name = q.trim();
    if (!name) return;
    const stock: Stock = { ...draftStock, id: newId('stk'), name };
    store.upsert('stocks', stock);
    store.upsert('menus', {
      id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: stock.id, qty: '1',
      stage_index: stageFor(stock, ings), source: 'manual', locked: 'FALSE', eaten: 'planned',
      reaction: '', note: '', updated_at: '', updated_by: '',
    });
    store.toast(stock.ingredient_ids
      ? `「${name}」を作る予定で入れました（作るものリストに出ます）`
      : `仮ストック「${name}」を入れました。あとでストック画面から食材を登録してください`);
    onClose();
  }

  function add() {
    if (!sels.length) return;
    for (const sel of sels) {
      // 使い切りのストックを予定に入れたら「作る予定」として一覧に戻す（在庫0のまま）
      if (!isActive(sel)) store.upsert('stocks', { ...sel, active: 'TRUE', quantity: '0', batches: '' });
      store.upsert('menus', {
        id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: sel.id, qty: '1',
        stage_index: stageFor(sel, ings), source: 'manual', locked: 'FALSE', eaten: 'planned',
        reaction: '', note: '', updated_at: '', updated_by: '',
      });
    }
    if (sels.length > 1) store.toast(`${sels.length}品を追加しました`);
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
          <div className="draft-add">
            <small className="muted">使う食材（タップで選択）</small>
            <div className="ings">
              {[...draftCands, ...draftPicked.filter((i) => !draftCands.includes(i))].map((i) => {
                const on = draftPicked.includes(i);
                const toggle = () => (draftCands.includes(i)
                  ? setPickOverride({ ...pickOverride, [i.id]: !on })
                  : setExtraIds(extraIds.filter((x) => x !== i.id)));
                return (
                  <button key={i.id} className={`pick${on ? ' on' : ''}`} onClick={toggle}>
                    {on ? '✓ ' : ''}<IngredientPill ing={i} />
                  </button>
                );
              })}
              <button className="pick add" onClick={() => setPicker(true)}>＋ほかの食材・新しい食材</button>
            </div>
            <button className="draft-btn" onClick={addDraft}>
              ＋「{q.trim()}」を{draftPicked.length ? <b>作る予定</b> : <b>仮ストック</b>}で入れる
              {' '}<Tags stock={draftStock} ings={ings} isNew={draftStock.ingredient_ids ? isNewFor(draftStock) : false} />
              <br /><small className="muted">
                {draftPicked.length ? '在庫0で予定に入り、作るものリストに出ます' : '名前だけ先に決めて予定に入れ、食材はあとで登録します'}
              </small>
            </button>
            {draftAlerts.filter((a) => a.level !== 'info').map((a, k) => (
              <div key={k} className={a.level === 'err' ? 'a-err' : 'a-warn'} style={{ marginTop: 4 }}>{a.level === 'err' ? '× ' : '! '}{a.msg}</div>
            ))}
          </div>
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
              className={`it${out ? ' out' : ''}${selected.includes(s.id) ? ' sel' : ''}`}
              aria-pressed={selected.includes(s.id)}
              onClick={() => toggle(s.id)}
            >
              <span className={`check${selected.includes(s.id) ? ' on' : ''}`}>{selected.includes(s.id) ? '✓' : ''}</span>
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
        {sels.length > 0 && (
          <div className="sel-list">
            <div className="muted">選んだもの（{sels.length}）・どれも1個ずつ入ります</div>
            {sels.map((s) => (
              <div className="sel-row" key={s.id}>
                <span>{s.name} <small className="muted">{amountLabel(s)}</small></span>
                <button aria-label={`${s.name}を外す`} onClick={() => toggle(s.id)}>✕</button>
              </div>
            ))}
          </div>
        )}
        {short.length > 0 && (
          <div className="muted">
            {short.map((s) => s.name).join('・')} は在庫が足りないので「作る予定」になります（ストック画面の「作るものリスト」に出ます）
          </div>
        )}
        {sels.length > 0 && (
          <div className="alerts">
            {selAlerts.length === 0
              ? <div className="a-info">i 追加しても新しい警告はありません</div>
              : selAlerts.map((a, i) => (
                <div key={i} className={a.level === 'err' ? 'a-err' : a.level === 'warn' ? 'a-warn' : 'a-info'}>
                  {a.level === 'err' ? '× ' : '! '}{a.msg}
                </div>
              ))}
          </div>
        )}
        <div className="btnrow">
          <button className="btn btn-sec" onClick={() => { onClose(); nav.go({ tab: 'stocks', edit: 'new', name: q.trim() }); }}>＋ストック登録</button>
          <button className="btn btn-pri" disabled={!sels.length} onClick={add}>{sels.length > 1 ? `${sels.length}品を追加する` : '追加する'}</button>
        </div>
      </div>
      {picker && (
        <IngredientPicker selected={draftPicked.map((i) => i.id).join(',')} onChange={setDraftIds} onClose={() => setPicker(false)} />
      )}
    </Sheet>
  );
}
