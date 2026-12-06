import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { NutritionSwatch, Sheet, Tags } from '../components/ui';
import { labelMD } from '../lib/dates';
import { newId } from '../lib/ids';
import { amountLabel, ingredientMap, isTrue, madeInfo, plannedCount, staleDays, stockIngredients, stockNutritions, } from '../lib/model';
import { store, useStore } from '../lib/store';
import { KIND_LABEL, SLOTS } from '../lib/types';
import { useNav } from '../lib/nav';
import { stageFor } from '../lib/auto';
import { dayChecks, makeCtx, newFoodDates } from '../lib/checks';
const isActive = (s) => isTrue(s.active) || s.active === '';
const rank = (s) => (!isActive(s) ? 2 : (Number(s.quantity) || 0) <= 0 ? 1 : 0);
const SHORT = {
    dup: '重複', new_day: '曜日NG', new_count: '新食材2品', ng: 'NG食材', solo: '単体NG', dislike: '苦手', new_meal: '新食材',
};
/** ストックを追加したときに新しく出るチェック結果 */
function addedAlerts(data, date, meal, slot, stockId) {
    const trial = {
        id: '__trial', date, meal_no: String(meal), slot, stock_id: stockId, qty: '1', stage_index: '', source: 'manual',
        locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: '', updated_by: '',
    };
    const c0 = makeCtx(data);
    const c1 = makeCtx({ ...data, menus: [...data.menus, trial] });
    const before = new Set(dayChecks(c0, date, newFoodDates(c0)).map((a) => a.msg));
    return dayChecks(c1, date, newFoodDates(c1)).filter((a) => !before.has(a.msg) && !['stock', 'nutrition', 'iron'].includes(a.code));
}
export function SlotSheet({ date, meal, slot, onClose }) {
    const data = useStore((s) => s.data);
    const nav = useNav();
    const ings = useMemo(() => ingredientMap(data), [data]);
    const [onlySlot, setOnlySlot] = useState(true);
    const [nut, setNut] = useState(null);
    const [q, setQ] = useState('');
    const [selected, setSelected] = useState(null);
    const [qty, setQty] = useState(1);
    const [showInactive, setShowInactive] = useState(false);
    const stale = staleDays(data);
    const slotLabel = SLOTS.find((s) => s.key === slot).label;
    const current = data.menus.filter((m) => m.date === date && Number(m.meal_no) === meal && m.slot === slot);
    const list = useMemo(() => {
        return data.stocks
            .filter((s) => showInactive || isActive(s))
            .filter((s) => !onlySlot || !s.slots || s.slots.split(',').includes(slot))
            .filter((s) => !nut || stockNutritions(s, ings).includes(nut))
            .filter((s) => {
            if (!q.trim())
                return true;
            const hay = s.name + stockIngredients(s, ings).map((i) => i.name).join(' ');
            return hay.includes(q.trim());
        })
            // 在庫ありを先に、その中で作成日が古い順。在庫切れ・使い切りは後ろ
            .sort((a, b) => rank(a) - rank(b) || (a.made_date || '9999').localeCompare(b.made_date || '9999'));
    }, [data.stocks, ings, onlySlot, nut, q, slot, showInactive]);
    const sel = data.stocks.find((s) => s.id === selected);
    const hints = useMemo(() => {
        const m = new Map();
        for (const s of list)
            m.set(s.id, addedAlerts(data, date, meal, slot, s.id));
        return m;
    }, [list, data, date, meal, slot]);
    const nfd = useMemo(() => newFoodDates(makeCtx(data)), [data]);
    const isNewFor = (stockId) => {
        const st = data.stocks.find((x) => x.id === stockId);
        if (!st)
            return false;
        return stockIngredients(st, ings).some((i) => (i.status === 'untried' || !i.status) && (!nfd.get(i.id) || nfd.get(i.id) >= date));
    };
    function add() {
        if (!sel)
            return;
        // 使い切りのストックを予定に入れたら「作る予定」として一覧に戻す（在庫0のまま）
        if (!isActive(sel))
            store.upsert('stocks', { ...sel, active: 'TRUE', quantity: '0' });
        store.upsert('menus', {
            id: newId('mnu'), date, meal_no: String(meal), slot, stock_id: sel.id, qty: String(qty),
            stage_index: stageFor(sel, ings), source: 'manual', locked: 'FALSE', eaten: 'planned',
            reaction: '', note: '', updated_at: '', updated_by: '',
        });
        onClose();
    }
    return (_jsxs(Sheet, { onClose: onClose, children: [_jsxs("h2", { children: [labelMD(date), " ", meal, "\u56DE\u76EE\u30FB", slotLabel] }), _jsxs("div", { className: "muted", children: ["\u73FE\u5728\uFF1A", current.length ? current.map((c) => data.stocks.find((s) => s.id === c.stock_id)?.name ?? '?').join('、') : 'なし'] }), _jsx("input", { className: "search", placeholder: "\u30B9\u30C8\u30C3\u30AF\u540D\u30FB\u98DF\u6750\u540D\u3067\u691C\u7D22", value: q, onChange: (e) => setQ(e.target.value) }), _jsxs("div", { className: "filters", children: [_jsxs("button", { className: onlySlot ? 'on' : '', onClick: () => setOnlySlot(true), children: [slotLabel, "\u5411\u3051"] }), _jsx("button", { className: !onlySlot ? 'on' : '', onClick: () => setOnlySlot(false), children: "\u3059\u3079\u3066" }), ['protein', 'carb', 'vitamin'].map((n) => (_jsx("button", { className: nut === n ? 'on' : '', onClick: () => setNut(nut === n ? null : n), children: { protein: '赤', carb: '黄', vitamin: '緑' }[n] }, n))), _jsx("button", { className: showInactive ? 'on' : '', onClick: () => setShowInactive(!showInactive), children: "\u4F7F\u3044\u5207\u308A\u3082" })] }), _jsxs("div", { className: "list", children: [list.length === 0 && _jsx("p", { className: "muted center", style: { padding: 16 }, children: "\u8A72\u5F53\u3059\u308B\u30B9\u30C8\u30C3\u30AF\u304C\u3042\u308A\u307E\u305B\u3093" }), list.map((s) => {
                        const stockQty = Number(s.quantity) || 0;
                        const remain = stockQty - plannedCount(data, s.id);
                        const mi = madeInfo(s, stale);
                        const out = stockQty <= 0;
                        const inactive = !isActive(s);
                        return (_jsxs("button", { className: `it${out ? ' out' : ''}${selected === s.id ? ' sel' : ''}`, onClick: () => { setSelected(s.id); setQty(1); }, children: [_jsx(NutritionSwatch, { nuts: stockNutritions(s, ings) }), _jsxs("span", { className: "nm", children: [s.name, " ", _jsx(Tags, { stock: s, ings: ings, isNew: isNewFor(s.id) }), _jsxs("small", { children: [KIND_LABEL[s.kind] ?? s.kind, " \u00B7 ", amountLabel(s), " \u00B7 ", mi.label] })] }), _jsxs("span", { className: "st", children: [inactive ? '使い切り' : out ? '在庫切れ' : `在庫${stockQty}`, _jsx("br", {}), _jsx("span", { className: remain < 0 ? 'neg' : '', children: out ? '作る予定に' : `残${remain}` }), mi.old && _jsxs(_Fragment, { children: [_jsx("br", {}), _jsx("span", { className: "old", children: "\u53E4\u3044" })] }), (hints.get(s.id) ?? []).filter((a) => SHORT[a.code]).slice(0, 2).map((a) => (_jsxs("span", { children: [_jsx("br", {}), _jsxs("span", { className: a.level === 'err' ? 'neg' : 'old', children: [a.level === 'err' ? '×' : '!', SHORT[a.code]] })] }, a.code)))] })] }, s.id));
                    })] }), sel && (_jsxs("div", { style: { marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }, children: [sel.name, " \u3092", _jsxs("span", { className: "stepper", children: [_jsx("button", { onClick: () => setQty(Math.max(1, qty - 1)), children: "\u2212" }), _jsx("span", { children: amountLabel(sel, qty) }), _jsx("button", { onClick: () => setQty(qty + 1), children: "\uFF0B" })] }), (Number(sel.quantity) || 0) - plannedCount(data, sel.id) < qty && (_jsx("div", { className: "muted", style: { width: '100%' }, children: "\u5728\u5EAB\u304C\u8DB3\u308A\u306A\u3044\u5206\u306F\u300C\u4F5C\u308B\u4E88\u5B9A\u300D\u306B\u306A\u308A\u307E\u3059\uFF08\u30B9\u30C8\u30C3\u30AF\u753B\u9762\u306E\u300C\u4F5C\u308B\u3082\u306E\u30EA\u30B9\u30C8\u300D\u306B\u51FA\u307E\u3059\uFF09" }))] })), sel && (_jsx("div", { className: "alerts", children: (hints.get(sel.id) ?? []).length === 0
                    ? _jsx("div", { className: "a-info", children: "i \u8FFD\u52A0\u3057\u3066\u3082\u65B0\u3057\u3044\u8B66\u544A\u306F\u3042\u308A\u307E\u305B\u3093" })
                    : (hints.get(sel.id) ?? []).map((a, i) => (_jsxs("div", { className: a.level === 'err' ? 'a-err' : a.level === 'warn' ? 'a-warn' : 'a-info', children: [a.level === 'err' ? '× ' : '! ', a.msg] }, i))) })), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => { onClose(); nav.go({ tab: 'stocks', edit: 'new' }); }, children: "\uFF0B\u30B9\u30C8\u30C3\u30AF\u767B\u9332" }), _jsx("button", { className: "btn btn-pri", disabled: !sel, onClick: add, children: "\u8FFD\u52A0\u3059\u308B" })] })] }));
}
