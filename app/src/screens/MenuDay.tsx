import { useMemo, useState } from 'react';
import { Dialog, Sheet, StockChip } from '../components/ui';
import { addDays, labelMD, parseDate, today, weekDays, weekStart, DOW } from '../lib/dates';
import { newId } from '../lib/ids';
import { amountLabel, ingredientMap, mealNutrition, mealsPerDay, menusOf, stockMap } from '../lib/model';
import { store, useStore } from '../lib/store';
import type { AllData, Menu, Slot } from '../lib/types';
import { SLOTS } from '../lib/types';
import { SlotSheet } from './SlotSheet';

export function dayMark(data: AllData, date: string): { mark: string; cls: string } {
  const stocks = stockMap(data);
  const ings = ingredientMap(data);
  const n = mealsPerDay(data, date);
  let any = false;
  let warn = false;
  for (let i = 1; i <= n; i++) {
    const ms = menusOf(data, date, i);
    if (ms.length) any = true;
    const set = mealNutrition(ms, stocks, ings);
    if (ms.length && set.size < 3) warn = true;
  }
  if (!any) return { mark: '', cls: '' };
  return warn ? { mark: '!', cls: 'dot-warn' } : { mark: '○', cls: 'dot-ok' };
}

export function MenuDay({ date, setDate }: { date: string; setDate: (d: string) => void }) {
  const data = useStore((s) => s.data);
  const [slotTarget, setSlotTarget] = useState<{ meal: number; slot: Slot } | null>(null);
  const [chipTarget, setChipTarget] = useState<Menu | null>(null);
  const [countChange, setCountChange] = useState<number | null>(null);

  const stocks = useMemo(() => stockMap(data), [data]);
  const ings = useMemo(() => ingredientMap(data), [data]);
  const ws = weekStart(date);
  const days = weekDays(ws);
  const n = mealsPerDay(data, date);
  const t = today();

  function go(d: string) {
    setDate(d);
    void store.ensureMenus(d);
  }

  function applyCount(count: number) {
    const same = data.meal_counts.find((m) => m.start_date === date);
    store.upsert('meal_counts', {
      id: same?.id ?? newId('mc'),
      start_date: date,
      meals_per_day: String(count),
      note: same?.note ?? '',
      updated_at: same?.updated_at ?? '',
      updated_by: same?.updated_by ?? '',
    });
    setCountChange(null);
  }

  const [y, m] = [parseDate(ws).getFullYear(), parseDate(ws).getMonth() + 1];

  return (
    <div className="content">
      <div className="daynav">
        <button className="arrow" aria-label="前の週" onClick={() => go(addDays(date, -7))}>◀</button>
        <b>{y}年{m}月 {labelMD(ws).replace(/（.）/, '')}〜</b>
        <button className="arrow" aria-label="次の週" onClick={() => go(addDays(date, 7))}>▶</button>
      </div>
      <div className="weekstrip">
        {days.map((d) => {
          const dm = dayMark(data, d);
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
        <b>{labelMD(date)}{date === t && <span className="muted">　今日</span>}</b>
        <span className="seg">
          {[1, 2, 3].map((c) => (
            <button key={c} className={c === n ? 'on' : ''} onClick={() => c !== n && setCountChange(c)}>{c}回食</button>
          ))}
        </span>
      </div>

      {Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
        const ms = menusOf(data, date, meal);
        const set = mealNutrition(ms, stocks, ings);
        return (
          <div className="meal" key={meal}>
            <div className="meal-h">
              <b>{meal}回目</b>
              {ms.length > 0 && (
                <span className="judge">
                  <span className={set.has('carb') ? 'j-ok' : 'j-ng'}>炭{set.has('carb') ? '○' : '×'}</span>
                  <span className={set.has('protein') ? 'j-ok' : 'j-ng'}>た{set.has('protein') ? '○' : '×'}</span>
                  <span className={set.has('vitamin') ? 'j-ok' : 'j-ng'}>ビ{set.has('vitamin') ? '○' : '×'}</span>
                </span>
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
                      const st = stocks.get(it.stock_id);
                      if (!st) return <span key={it.id} className="chip" style={{ background: '#eee' }}>（削除されたストック）</span>;
                      return <StockChip key={it.id} stock={st} ings={ings} qty={Number(it.qty) || 1} onClick={() => setChipTarget(it)} />;
                    })}
                  </span>
                  <button className="add" aria-label={`${meal}回目 ${s.label}に追加`} onClick={() => setSlotTarget({ meal, slot: s.key })}>+</button>
                </div>
              );
            })}
          </div>
        );
      })}
      <p className="muted center">カードをタップすると量の変更・削除ができます</p>

      {slotTarget && <SlotSheet date={date} meal={slotTarget.meal} slot={slotTarget.slot} onClose={() => setSlotTarget(null)} />}
      {chipTarget && <ChipSheet menu={chipTarget} onClose={() => setChipTarget(null)} />}
      {countChange && (
        <Dialog onClose={() => setCountChange(null)}>
          <h2>食事回数の変更</h2>
          <p>{labelMD(date)} 以降を <b>{countChange}回食</b> にしますか？</p>
          <p className="muted" style={{ marginTop: 6 }}>この日より前の献立はそのまま。履歴は設定画面で確認・削除できます。</p>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setCountChange(null)}>やめる</button>
            <button className="btn btn-pri" onClick={() => applyCount(countChange)}>変更する</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}

function ChipSheet({ menu, onClose }: { menu: Menu; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const stock = data.stocks.find((s) => s.id === menu.stock_id);
  const [qty, setQty] = useState(Number(menu.qty) || 1);
  const slotLabel = SLOTS.find((s) => s.key === menu.slot)?.label;

  function save() {
    store.upsert('menus', { ...menu, qty: String(qty) });
    onClose();
  }
  function del() {
    store.remove('menus', menu.id);
    onClose();
  }

  return (
    <Sheet onClose={onClose}>
      <h2>{labelMD(menu.date)} {menu.meal_no}回目・{slotLabel}</h2>
      <p style={{ fontSize: 15, marginBottom: 10 }}>{stock?.name ?? '（削除されたストック）'}</p>
      {stock && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          量
          <span className="stepper">
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span>{amountLabel(stock, qty)}</span>
            <button onClick={() => setQty(qty + 1)}>＋</button>
          </span>
        </div>
      )}
      <div className="btnrow">
        <button className="btn btn-danger" onClick={del}>献立から外す</button>
        <button className="btn btn-pri" onClick={save}>OK</button>
      </div>
    </Sheet>
  );
}
