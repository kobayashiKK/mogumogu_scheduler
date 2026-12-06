import { useMemo } from 'react';
import { StockChip } from '../components/ui';
import { addDays, labelMD, weekDays, weekStart } from '../lib/dates';
import { ingredientMap, mealsPerDay, menusOf, nutritionStyle, stockMap } from '../lib/model';
import { store, useStore } from '../lib/store';
import { dayMark } from './MenuDay';

export function MenuWeek({ date, setDate, openDay }: { date: string; setDate: (d: string) => void; openDay: (d: string) => void }) {
  const data = useStore((s) => s.data);
  const stocks = useMemo(() => stockMap(data), [data]);
  const ings = useMemo(() => ingredientMap(data), [data]);
  const ws = weekStart(date);

  function go(d: string) {
    setDate(d);
    void store.ensureMenus(d);
  }

  return (
    <div className="content">
      <div className="daynav">
        <button className="arrow" aria-label="前の週" onClick={() => go(addDays(date, -7))}>◀</button>
        <b>{labelMD(ws)}〜{labelMD(addDays(ws, 6))}</b>
        <button className="arrow" aria-label="次の週" onClick={() => go(addDays(date, 7))}>▶</button>
      </div>
      <div className="legend">
        <span style={nutritionStyle(['carb'])}>炭水化物</span>
        <span style={nutritionStyle(['protein'])}>たんぱく質</span>
        <span style={nutritionStyle(['vitamin'])}>ビタミン</span>
        <span style={{ border: '2px solid #ff6a00' }}>NEW</span>
      </div>
      {weekDays(ws).map((d) => {
        const n = mealsPerDay(data, d);
        const dm = dayMark(data, d);
        const total = menusOf(data, d).length;
        return (
          <button key={d} className="wk-day" onClick={() => openDay(d)}>
            <div className="h">
              <b>{labelMD(d)}</b>
              <span className="muted">{n}回食</span>
              <span className={`st ${dm.cls}`}>{total === 0 ? '未入力' : dm.mark === '!' ? '! 栄養不足あり' : '○'}</span>
            </div>
            {total > 0 &&
              Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
                const ms = menusOf(data, d, meal);
                return (
                  <div className="wk-row" key={meal}>
                    <span className="n">{meal}回</span>
                    {ms.length === 0 && <span className="muted">-</span>}
                    {ms.map((m) => {
                      const st = stocks.get(m.stock_id);
                      return st ? <StockChip key={m.id} stock={st} ings={ings} small /> : null;
                    })}
                  </div>
                );
              })}
          </button>
        );
      })}
    </div>
  );
}
