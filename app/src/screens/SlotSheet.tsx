import { useMemo, useState } from 'react';
import { NutritionSwatch, Sheet, Tags } from '../components/ui';
import { labelMD } from '../lib/dates';
import { newId } from '../lib/ids';
import {
  amountLabel, ingredientMap, isTrue, madeInfo, plannedCount, staleDays, stockIngredients, stockNutritions,
} from '../lib/model';
import { store, useStore } from '../lib/store';
import type { Nutrition, Slot } from '../lib/types';
import { KIND_LABEL, SLOTS } from '../lib/types';
import { useNav } from '../lib/nav';

export function SlotSheet({ date, meal, slot, onClose }: { date: string; meal: number; slot: Slot; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const ings = useMemo(() => ingredientMap(data), [data]);
  const [onlySlot, setOnlySlot] = useState(true);
  const [nut, setNut] = useState<Nutrition | null>(null);
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [qty, setQty] = useState(1);
  const stale = staleDays(data);
  const slotLabel = SLOTS.find((s) => s.key === slot)!.label;

  const current = data.menus.filter((m) => m.date === date && Number(m.meal_no) === meal && m.slot === slot);

  const list = useMemo(() => {
    return data.stocks
      .filter((s) => isTrue(s.active) || s.active === '')
      .filter((s) => !onlySlot || !s.slots || s.slots.split(',').includes(slot))
      .filter((s) => !nut || stockNutritions(s, ings).includes(nut))
      .filter((s) => {
        if (!q.trim()) return true;
        const hay = s.name + stockIngredients(s, ings).map((i) => i.name).join(' ');
        return hay.includes(q.trim());
      })
      .sort((a, b) => (a.made_date || '9999').localeCompare(b.made_date || '9999'));
  }, [data.stocks, ings, onlySlot, nut, q, slot]);

  const sel = data.stocks.find((s) => s.id === selected);

  function add() {
    if (!sel) return;
    store.upsert('menus', {
      id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: sel.id, qty: String(qty),
      stage_index: sel.stage_index, source: 'manual', locked: 'FALSE', eaten: 'planned',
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
      </div>
      <div className="list">
        {list.length === 0 && <p className="muted center" style={{ padding: 16 }}>該当するストックがありません</p>}
        {list.map((s) => {
          const stockQty = Number(s.quantity) || 0;
          const remain = stockQty - plannedCount(data, s.id);
          const mi = madeInfo(s, stale);
          const out = stockQty <= 0;
          return (
            <button
              key={s.id}
              className={`it${out ? ' dis' : ''}${selected === s.id ? ' sel' : ''}`}
              disabled={out}
              onClick={() => { setSelected(s.id); setQty(1); }}
            >
              <NutritionSwatch nuts={stockNutritions(s, ings)} />
              <span className="nm">
                {s.name} <Tags stock={s} ings={ings} />
                <small>{KIND_LABEL[s.kind] ?? s.kind} · {amountLabel(s)} · {mi.label}</small>
              </span>
              <span className="st">
                {out ? '在庫切れ' : `在庫${stockQty}`}
                {!out && <><br /><span className={remain < 0 ? 'neg' : ''}>残{remain}</span></>}
                {mi.old && <><br /><span className="old">古い</span></>}
              </span>
            </button>
          );
        })}
      </div>
      {sel && (
        <div style={{ marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {sel.name} を
          <span className="stepper">
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span>{amountLabel(sel, qty)}</span>
            <button onClick={() => setQty(qty + 1)}>＋</button>
          </span>
        </div>
      )}
      <div className="btnrow">
        <button className="btn btn-sec" onClick={() => { onClose(); nav.go({ tab: 'stocks', edit: 'new' }); }}>＋ストック登録</button>
        <button className="btn btn-pri" disabled={!sel} onClick={add}>追加する</button>
      </div>
    </Sheet>
  );
}
