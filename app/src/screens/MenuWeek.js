import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { StockChip } from '../components/ui';
import { hasAllergen, lastAllergenDate, newIngredientsOn } from '../lib/checks';
import { addDays, diffDays, labelMD, parseDate, today, weekDays, weekStart, DOW } from '../lib/dates';
import { mealsPerDay, menusOf, nutritionStyle, stockIngredients } from '../lib/model';
import { periodicRules } from '../lib/rules';
import { store } from '../lib/store';
import { useCtx } from '../lib/useCtx';
import { dayMark } from './MenuDay';
export function MenuWeek({ date, setDate, openDay }) {
    const { ctx, nfd } = useCtx();
    const data = ctx.data;
    const ws = weekStart(date);
    const days = weekDays(ws);
    const rules = periodicRules(data).filter((r) => r.enabled);
    const t = today();
    function go(d) {
        setDate(d);
        void store.ensureMenus(d);
    }
    return (_jsxs("div", { className: "content", children: [_jsxs("div", { className: "daynav", children: [_jsx("button", { className: "arrow", "aria-label": "\u524D\u306E\u9031", onClick: () => go(addDays(date, -7)), children: "\u25C0" }), _jsxs("b", { children: [labelMD(ws), "\u301C", labelMD(addDays(ws, 6))] }), _jsx("button", { className: "arrow", "aria-label": "\u6B21\u306E\u9031", onClick: () => go(addDays(date, 7)), children: "\u25B6" })] }), _jsxs("div", { className: "legend", children: [_jsx("span", { style: nutritionStyle(['carb']), children: "\u70AD\u6C34\u5316\u7269" }), _jsx("span", { style: nutritionStyle(['protein']), children: "\u305F\u3093\u3071\u304F\u8CEA" }), _jsx("span", { style: nutritionStyle(['vitamin']), children: "\u30D3\u30BF\u30DF\u30F3" }), _jsx("span", { style: { border: '2px solid #ff6a00' }, children: "NEW" })] }), rules.length > 0 && (_jsxs("div", { className: "tracker", children: [_jsxs("div", { className: "tr muted", children: [_jsx("span", { className: "l" }), days.map((d) => _jsx("span", { children: DOW[parseDate(d).getDay()] }, d)), _jsx("span", { className: "r", children: "\u76EE\u6A19" })] }), rules.map((r) => {
                        const hits = days.map((d) => hasAllergen(ctx, d, r.allergen));
                        const cnt = hits.filter(Boolean).length;
                        // 今週を表示しているときだけ「前回から何日空いているか」を出す
                        const thisWeek = ws <= t && t <= addDays(ws, 6);
                        const last = thisWeek ? lastAllergenDate(ctx, r.allergen, addDays(t, 1)) : null;
                        const gap = last ? diffDays(last, t) : null;
                        return (_jsxs("div", { className: "tr", children: [_jsx("span", { className: "l", children: r.label }), hits.map((h, i) => _jsx("span", { children: _jsx("i", { className: h ? 'on-d' : 'off-d' }) }, i)), _jsxs("span", { className: "r", style: cnt < r.per_week ? { color: '#c25b00' } : undefined, children: [cnt, "/", r.per_week, " ", cnt >= r.per_week ? '○' : '!', gap !== null && gap > r.max_gap && _jsxs(_Fragment, { children: [_jsx("br", {}), "\u524D\u56DE\u304B\u3089", gap, "\u65E5"] })] })] }, r.allergen));
                    })] })), days.map((d) => {
                const n = mealsPerDay(data, d);
                const dm = dayMark(ctx, nfd, d);
                const total = menusOf(data, d).length;
                const news = newIngredientsOn(ctx, d, nfd);
                const errs = dm.alerts.filter((a) => a.level === 'err').length;
                const warns = dm.alerts.filter((a) => a.level === 'warn').length;
                return (_jsxs("button", { className: "wk-day", onClick: () => openDay(d), style: errs ? { borderColor: '#e57368' } : undefined, children: [_jsxs("div", { className: "h", children: [_jsx("b", { children: labelMD(d) }), _jsxs("span", { className: "muted", children: [n, "\u56DE\u98DF"] }), _jsx("span", { className: `st ${dm.cls}`, children: total === 0 ? '未入力' : errs ? `× エラー${errs}` : warns ? `! 警告${warns}` : '○ OK' })] }), total > 0 &&
                            Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
                                const ms = menusOf(data, d, meal);
                                return (_jsxs("div", { className: "wk-row", children: [_jsxs("span", { className: "n", children: [meal, "\u56DE"] }), ms.length === 0 && _jsx("span", { className: "muted", children: "-" }), ms.map((m) => {
                                            const st = ctx.stocks.get(m.stock_id);
                                            return st ? (_jsx(StockChip, { stock: st, ings: ctx.ings, small: true, isNew: stockIngredients(st, ctx.ings).some((i) => news.has(i.id)), eaten: m.eaten }, m.id)) : null;
                                        })] }, meal));
                            }), errs > 0 && (_jsx("div", { className: "alerts", children: dm.alerts.filter((a) => a.level === 'err').map((a, i) => _jsxs("div", { className: "a-err", children: ["\u00D7 ", a.msg] }, i)) }))] }, d));
            })] }));
}
