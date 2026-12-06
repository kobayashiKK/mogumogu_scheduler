import { StockChip } from '../components/ui';
import { hasAllergen, lastAllergenDate, newIngredientsOn } from '../lib/checks';
import { addDays, diffDays, labelMD, parseDate, today, weekDays, weekStart, DOW } from '../lib/dates';
import { mealsPerDay, menusOf, nutritionStyle, stockIngredients } from '../lib/model';
import { periodicRules } from '../lib/rules';
import { store } from '../lib/store';
import { useCtx } from '../lib/useCtx';
import { dayMark } from './MenuDay';

export function MenuWeek({ date, setDate, openDay }: { date: string; setDate: (d: string) => void; openDay: (d: string) => void }) {
  const { ctx, nfd } = useCtx();
  const data = ctx.data;
  const ws = weekStart(date);
  const days = weekDays(ws);
  const rules = periodicRules(data).filter((r) => r.enabled);
  const t = today();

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

      {rules.length > 0 && (
        <div className="tracker">
          <div className="tr muted"><span className="l" />{days.map((d) => <span key={d}>{DOW[parseDate(d).getDay()]}</span>)}<span className="r">目標</span></div>
          {rules.map((r) => {
            const hits = days.map((d) => hasAllergen(ctx, d, r.allergen));
            const cnt = hits.filter(Boolean).length;
            // 今週を表示しているときだけ「前回から何日空いているか」を出す
            const thisWeek = ws <= t && t <= addDays(ws, 6);
            const last = thisWeek ? lastAllergenDate(ctx, r.allergen, addDays(t, 1)) : null;
            const gap = last ? diffDays(last, t) : null;
            return (
              <div className="tr" key={r.allergen}>
                <span className="l">{r.label}</span>
                {hits.map((h, i) => <span key={i}><i className={h ? 'on-d' : 'off-d'} /></span>)}
                <span className="r" style={cnt < r.per_week ? { color: '#c25b00' } : undefined}>
                  {cnt}/{r.per_week} {cnt >= r.per_week ? '○' : '!'}
                  {gap !== null && gap > r.max_gap && <><br />前回から{gap}日</>}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {days.map((d) => {
        const n = mealsPerDay(data, d);
        const dm = dayMark(ctx, nfd, d);
        const total = menusOf(data, d).length;
        const news = newIngredientsOn(ctx, d, nfd);
        const errs = dm.alerts.filter((a) => a.level === 'err').length;
        const warns = dm.alerts.filter((a) => a.level === 'warn').length;
        return (
          <button key={d} className="wk-day" onClick={() => openDay(d)} style={errs ? { borderColor: '#e57368' } : undefined}>
            <div className="h">
              <b>{labelMD(d)}</b>
              <span className="muted">{n}回食</span>
              <span className={`st ${dm.cls}`}>
                {total === 0 ? '未入力' : errs ? `× エラー${errs}` : warns ? `! 警告${warns}` : '○ OK'}
              </span>
            </div>
            {total > 0 &&
              Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
                const ms = menusOf(data, d, meal);
                return (
                  <div className="wk-row" key={meal}>
                    <span className="n">{meal}回</span>
                    {ms.length === 0 && <span className="muted">-</span>}
                    {ms.map((m) => {
                      const st = ctx.stocks.get(m.stock_id);
                      return st ? (
                        <StockChip key={m.id} stock={st} ings={ctx.ings} small
                          isNew={stockIngredients(st, ctx.ings).some((i) => news.has(i.id))} eaten={m.eaten} />
                      ) : null;
                    })}
                  </div>
                );
              })}
            {errs > 0 && (
              <div className="alerts">
                {dm.alerts.filter((a) => a.level === 'err').map((a, i) => <div key={i} className="a-err">× {a.msg}</div>)}
              </div>
            )}
          </button>
        );
      })}
    </div>
  );
}
