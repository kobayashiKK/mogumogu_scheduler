import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { Dialog, Sheet, StockChip } from '../components/ui';
import { autoPlace } from '../lib/auto';
import { dayChecks, newIngredientsOn, worstLevel } from '../lib/checks';
import { addDays, labelMD, parseDate, shortMD, today, weekDays, weekStart, DOW } from '../lib/dates';
import { newId } from '../lib/ids';
import { amountLabel, isTrue, mealNutrition, mealsPerDay, menusOf, stockIngredients } from '../lib/model';
import { stageSuggestions } from '../lib/record';
import { parseStages } from '../lib/rules';
import { store, useStore } from '../lib/store';
import { SLOTS } from '../lib/types';
import { useCtx } from '../lib/useCtx';
import { EatenSheet } from './EatenSheet';
import { SlotSheet } from './SlotSheet';
const MARK = {
    err: { mark: '×', cls: 'dot-err' },
    warn: { mark: '!', cls: 'dot-warn' },
    info: { mark: '○', cls: 'dot-ok' },
};
export function dayMark(ctx, nfd, date) {
    if (!ctx.data.menus.some((m) => m.date === date))
        return { mark: '', cls: '', alerts: [] };
    const alerts = dayChecks(ctx, date, nfd);
    const w = worstLevel(alerts);
    return { ...(w ? MARK[w] : { mark: '○', cls: 'dot-ok' }), alerts };
}
/** 献立に表示する段階（短く） */
export function stageLabel(ctx, m) {
    if (m.stage_index === '')
        return '';
    const s = ctx.stocks.get(m.stock_id);
    if (!s)
        return '';
    for (const i of stockIngredients(s, ctx.ings)) {
        const st = parseStages(i.stages);
        if (st.length)
            return st[Number(m.stage_index)] ?? '';
    }
    return '';
}
export function MenuDay({ date, setDate }) {
    const { ctx, nfd } = useCtx();
    const data = ctx.data;
    const [slotTarget, setSlotTarget] = useState(null);
    const [chipTarget, setChipTarget] = useState(null);
    const [eatTarget, setEatTarget] = useState(null);
    const [countChange, setCountChange] = useState(null);
    const [auto, setAuto] = useState(null);
    const ws = weekStart(date);
    const days = weekDays(ws);
    const n = mealsPerDay(data, date);
    const t = today();
    const alerts = useMemo(() => dayChecks(ctx, date, nfd), [ctx, nfd, date]);
    const news = useMemo(() => newIngredientsOn(ctx, date, nfd), [ctx, nfd, date]);
    const suggestions = useMemo(() => stageSuggestions(ctx), [ctx]);
    function go(d) {
        setDate(d);
        void store.ensureMenus(d);
    }
    function applyCount(count) {
        const same = data.meal_counts.find((m) => m.start_date === date);
        store.upsert('meal_counts', {
            id: same?.id ?? newId('mc'), start_date: date, meals_per_day: String(count), note: same?.note ?? '',
            updated_at: same?.updated_at ?? '', updated_by: same?.updated_by ?? '',
        });
        setCountChange(null);
    }
    function applyAuto(r) {
        r.removes.forEach((m) => store.remove('menus', m.id));
        r.adds.forEach((m) => store.upsert('menus', m));
        setAuto(null);
        store.toast(`${r.adds.length}件を配置しました`);
    }
    const [y, mo] = [parseDate(ws).getFullYear(), parseDate(ws).getMonth() + 1];
    return (_jsxs("div", { className: "content", children: [_jsxs("div", { className: "daynav", children: [_jsx("button", { className: "arrow", "aria-label": "\u524D\u306E\u9031", onClick: () => go(addDays(date, -7)), children: "\u25C0" }), _jsxs("b", { children: [y, "\u5E74", mo, "\u6708 ", shortMD(ws), "\u301C"] }), _jsx("button", { className: "arrow", "aria-label": "\u6B21\u306E\u9031", onClick: () => go(addDays(date, 7)), children: "\u25B6" })] }), _jsx("div", { className: "weekstrip", children: days.map((d) => {
                    const dm = dayMark(ctx, nfd, d);
                    return (_jsxs("button", { className: `${d === date ? 'sel' : ''} ${d === t ? 'today' : ''}`, onClick: () => go(d), children: [DOW[parseDate(d).getDay()], _jsx("b", { children: parseDate(d).getDate() }), _jsx("i", { className: d === date ? '' : dm.cls, children: dm.mark })] }, d));
                }) }), _jsxs("div", { className: "daynav", style: { margin: '6px 0 8px' }, children: [_jsxs("b", { children: [labelMD(date), date === t && _jsx("span", { className: "muted", children: "\u3000\u4ECA\u65E5" })] }), _jsx("span", { className: "seg", children: [1, 2, 3].map((c) => (_jsxs("button", { className: c === n ? 'on' : '', onClick: () => c !== n && setCountChange(c), children: [c, "\u56DE\u98DF"] }, c))) })] }), suggestions.length > 0 && (_jsx("div", { className: "alerts", style: { marginBottom: 8 }, children: suggestions.map((s) => (_jsxs("div", { className: "a-info", style: { display: 'flex', alignItems: 'center', gap: 8 }, children: [_jsxs("span", { style: { flex: 1 }, children: ["\u300C", s.ing.name, "\u300D\u306F\u300C", s.current, "\u300D\u3092", s.done, "\u56DE\u30AF\u30EA\u30A2\u3002\u6B21\u306F\u300C", s.next, "\u300D\u306B\u9032\u3081\u307E\u3059\u304B\uFF1F"] }), _jsx("button", { className: "btn btn-blue", style: { padding: '4px 10px', fontSize: 12 }, onClick: () => store.upsert('ingredients', { ...s.ing, stage_index: String((Number(s.ing.stage_index) || 0) + 1) }), children: "\u9032\u3081\u308B" })] }, s.ing.id))) })), Array.from({ length: n }, (_, i) => i + 1).map((meal) => {
                const ms = menusOf(data, date, meal);
                const set = mealNutrition(ms.filter((m) => m.eaten !== 'skipped'), ctx.stocks, ctx.ings);
                const recorded = ms.length > 0 && ms.every((m) => m.eaten !== 'planned');
                return (_jsxs("div", { className: "meal", children: [_jsxs("div", { className: "meal-h", children: [_jsxs("b", { children: [meal, "\u56DE\u76EE"] }), ms.length > 0 && (_jsxs("span", { className: "judge", children: [_jsxs("span", { className: set.has('carb') ? 'j-ok' : 'j-ng', children: ["\u70AD", set.has('carb') ? '○' : '×'] }), _jsxs("span", { className: set.has('protein') ? 'j-ok' : 'j-ng', children: ["\u305F", set.has('protein') ? '○' : '×'] }), _jsxs("span", { className: set.has('vitamin') ? 'j-ok' : 'j-ng', children: ["\u30D3", set.has('vitamin') ? '○' : '×'] })] })), ms.length > 0 && date <= t && (_jsx("button", { className: `eatbtn${recorded ? ' done' : ''}`, onClick: () => setEatTarget(meal), children: recorded ? '記録済み' : '食べた？' }))] }), SLOTS.map((s) => {
                            const items = ms.filter((x) => x.slot === s.key);
                            return (_jsxs("div", { className: "row", children: [_jsx("span", { className: "lbl", children: s.label }), _jsxs("span", { className: "chips", children: [items.length === 0 && _jsx("span", { className: "empty", children: "\u672A\u8A2D\u5B9A" }), items.map((it) => {
                                                const st = ctx.stocks.get(it.stock_id);
                                                if (!st)
                                                    return _jsx("span", { className: "chip", style: { background: '#eee' }, children: "\uFF08\u524A\u9664\u3055\u308C\u305F\u30B9\u30C8\u30C3\u30AF\uFF09" }, it.id);
                                                const isNew = stockIngredients(st, ctx.ings).some((i) => news.has(i.id));
                                                return (_jsx(StockChip, { stock: st, ings: ctx.ings, qty: Number(it.qty) || 1, isNew: isNew, stage: stageLabel(ctx, it), auto: it.source === 'auto', locked: isTrue(it.locked), eaten: it.eaten, onClick: () => setChipTarget(it) }, it.id));
                                            })] }), _jsx("button", { className: "add", "aria-label": `${meal}回目 ${s.label}に追加`, onClick: () => setSlotTarget({ meal, slot: s.key }), children: "+" })] }, s.key));
                        })] }, meal));
            }), menusOf(data, date).length > 0 && (_jsxs("div", { className: "daysum", children: [_jsxs("h3", { children: [shortMD(date), " \u306E1\u65E5\u30C1\u30A7\u30C3\u30AF"] }), alerts.length === 0 ? (_jsx("div", { className: "alerts", children: _jsx("div", { className: "a-info", children: "\u25CB \u554F\u984C\u3042\u308A\u307E\u305B\u3093" }) })) : (_jsx("div", { className: "alerts", children: alerts.map((a, i) => (_jsxs("div", { className: a.level === 'err' ? 'a-err' : a.level === 'warn' ? 'a-warn' : 'a-info', children: [a.level === 'err' ? '× ' : a.level === 'warn' ? '! ' : 'i ', a.msg] }, i))) }))] })), _jsx("div", { className: "btnrow", style: { marginTop: 4 }, children: _jsx("button", { className: "btn btn-blue", onClick: () => setAuto(autoPlace(data, ws, t)), children: "\u2728 \u4ECA\u9031\u306E\u5B9A\u671F\u98DF\u6750\u3092\u81EA\u52D5\u914D\u7F6E" }) }), _jsx("p", { className: "muted center", style: { marginTop: 8 }, children: "\u30AB\u30FC\u30C9\u3092\u30BF\u30C3\u30D7\u3059\u308B\u3068\u91CF\u306E\u5909\u66F4\u30FB\u56FA\u5B9A\u30FB\u524A\u9664\u304C\u3067\u304D\u307E\u3059" }), slotTarget && _jsx(SlotSheet, { date: date, meal: slotTarget.meal, slot: slotTarget.slot, onClose: () => setSlotTarget(null) }), chipTarget && _jsx(ChipSheet, { menu: chipTarget, onClose: () => setChipTarget(null) }), eatTarget && _jsx(EatenSheet, { date: date, meal: eatTarget, onClose: () => setEatTarget(null) }), auto && _jsx(AutoDialog, { result: auto, ws: ws, onApply: () => applyAuto(auto), onClose: () => setAuto(null) }), countChange && (_jsxs(Dialog, { onClose: () => setCountChange(null), children: [_jsx("h2", { children: "\u98DF\u4E8B\u56DE\u6570\u306E\u5909\u66F4" }), _jsxs("p", { children: [labelMD(date), " \u4EE5\u964D\u3092 ", _jsxs("b", { children: [countChange, "\u56DE\u98DF"] }), " \u306B\u3057\u307E\u3059\u304B\uFF1F"] }), _jsx("p", { className: "muted", style: { marginTop: 6 }, children: "\u3053\u306E\u65E5\u3088\u308A\u524D\u306E\u732E\u7ACB\u306F\u305D\u306E\u307E\u307E\u3002\u5C65\u6B74\u306F\u8A2D\u5B9A\u753B\u9762\u3067\u78BA\u8A8D\u30FB\u524A\u9664\u3067\u304D\u307E\u3059\u3002" }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => setCountChange(null), children: "\u3084\u3081\u308B" }), _jsx("button", { className: "btn btn-pri", onClick: () => applyCount(countChange), children: "\u5909\u66F4\u3059\u308B" })] })] }))] }));
}
function AutoDialog({ result, ws, onApply, onClose }) {
    return (_jsxs(Dialog, { onClose: onClose, children: [_jsxs("h2", { children: ["\u81EA\u52D5\u914D\u7F6E\uFF08", shortMD(ws), "\u301C", shortMD(addDays(ws, 6)), "\uFF09"] }), _jsx("div", { style: { maxHeight: '55dvh', overflowY: 'auto' }, children: _jsxs("table", { className: "tbl", children: [_jsx("thead", { children: _jsxs("tr", { children: [_jsx("th", { children: "\u98DF\u6750" }), _jsx("th", { children: "\u914D\u7F6E" }), _jsx("th", { children: "\u30E1\u30E2" })] }) }), _jsx("tbody", { children: result.reports.map((r) => (_jsxs("tr", { children: [_jsxs("td", { children: [_jsx("span", { className: "tag t-alg", children: r.rule.label }), _jsx("br", {}), _jsxs("span", { className: "muted", children: ["\u9031", r.rule.per_week, "\u56DE"] })] }), _jsxs("td", { children: [r.existing.length > 0 && _jsxs("div", { className: "muted", children: ["\u5165\u529B\u6E08\u307F\uFF1A", r.existing.map((d) => DOW[parseDate(d).getDay()]).join('・')] }), r.placed.map((p) => (_jsxs("div", { children: [DOW[parseDate(p.date).getDay()], " ", p.meal, "\u56DE\u76EE ", p.slot, _jsx("br", {}), _jsx("span", { className: "muted", children: p.stock })] }, p.date))), r.placed.length === 0 && r.existing.length === 0 && _jsx("span", { className: "muted", children: "\u306A\u3057" })] }), _jsxs("td", { children: [r.shortfall > 0 && _jsxs("span", { className: "neg", children: ["\u3042\u3068", r.shortfall, "\u56DE\u4E0D\u8DB3", _jsx("br", {})] }), _jsx("span", { className: "muted", children: r.notes.join(' / ') })] })] }, r.rule.allergen))) })] }) }), result.removes.length > 0 && _jsxs("p", { className: "muted", style: { marginTop: 6 }, children: ["\u203B \u524D\u56DE\u81EA\u52D5\u3067\u5165\u308C\u305F ", result.removes.length, " \u4EF6\u306F\u7F6E\u304D\u76F4\u3057\u307E\u3059\uFF08\u624B\u5165\u529B\u30FB\u56FA\u5B9A\u306F\u6B8B\u3057\u307E\u3059\uFF09"] }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: onClose, children: "\u3084\u3081\u308B" }), _jsxs("button", { className: "btn btn-pri", disabled: result.adds.length === 0 && result.removes.length === 0, onClick: onApply, children: ["\u9069\u7528\u3059\u308B\uFF08", result.adds.length, "\u4EF6\uFF09"] })] })] }));
}
function ChipSheet({ menu, onClose }) {
    const { ctx } = useCtx();
    const data = useStore((s) => s.data);
    const stock = data.stocks.find((s) => s.id === menu.stock_id);
    const [qty, setQty] = useState(Number(menu.qty) || 1);
    const [locked, setLocked] = useState(isTrue(menu.locked));
    const slotLabel = SLOTS.find((s) => s.key === menu.slot)?.label;
    const stageIng = stock ? stockIngredients(stock, ctx.ings).find((i) => parseStages(i.stages).length) : undefined;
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
    return (_jsxs(Sheet, { onClose: onClose, children: [_jsxs("h2", { children: [labelMD(menu.date), " ", menu.meal_no, "\u56DE\u76EE\u30FB", slotLabel] }), _jsxs("p", { style: { fontSize: 15, marginBottom: 10 }, children: [stock?.name ?? '（削除されたストック）', " ", menu.source === 'auto' && _jsx("span", { className: "tag t-auto", children: "\u81EA\u52D5" })] }), stock && (_jsxs("div", { style: { display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }, children: ["\u91CF", _jsxs("span", { className: "stepper", children: [_jsx("button", { onClick: () => setQty(Math.max(1, qty - 1)), children: "\u2212" }), _jsx("span", { children: amountLabel(stock, qty) }), _jsx("button", { onClick: () => setQty(qty + 1), children: "\uFF0B" })] })] })), stages.length > 0 && (_jsxs("div", { className: "form", style: { marginBottom: 10 }, children: [_jsxs("label", { className: "lb", htmlFor: "stg", children: ["\u6BB5\u968E\uFF08", stageIng.name, "\u30FB\u4ECA\u306F\u300C", stages[Number(stageIng.stage_index) || 0], "\u300D\uFF09"] }), _jsxs("select", { id: "stg", className: "in", value: stage, onChange: (e) => setStage(e.target.value), children: [_jsx("option", { value: "", children: "\u6307\u5B9A\u306A\u3057" }), stages.map((s, i) => _jsxs("option", { value: String(i), children: [i + 1, ". ", s] }, i))] })] })), _jsx("div", { className: "radio", children: _jsx("button", { className: locked ? 'on' : '', onClick: () => setLocked(!locked), children: locked ? '固定中（自動配置で動かさない）' : '固定する（自動配置で動かさない）' }) }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-danger", onClick: del, children: "\u732E\u7ACB\u304B\u3089\u5916\u3059" }), _jsx("button", { className: "btn btn-pri", onClick: save, children: "OK" })] })] }));
}
