import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useMemo, useState } from 'react';
import { Dialog, IngredientPill, Radio, Sheet } from '../components/ui';
import { addDays, labelMD, today } from '../lib/dates';
import { newId } from '../lib/ids';
import { amountLabel, ingredientMap, isTrue, madeInfo, plannedCount, staleDays, stockIngredients, stockTags, } from '../lib/model';
import { useNav } from '../lib/nav';
import { store, useStore } from '../lib/store';
import { ALLERGEN_LABEL, KIND_LABEL, NUTRITION_LABEL, SLOTS } from '../lib/types';
export function StockList() {
    const data = useStore((s) => s.data);
    const nav = useNav();
    const ings = useMemo(() => ingredientMap(data), [data]);
    const [kind, setKind] = useState('all');
    const [sort, setSort] = useState('made');
    const [showInactive, setShowInactive] = useState(false);
    const stale = staleDays(data);
    const rows = data.stocks
        .filter((s) => showInactive || isTrue(s.active) || s.active === '')
        .map((s) => ({ s, qty: Number(s.quantity) || 0, planned: plannedCount(data, s.id) }))
        .map((r) => ({ ...r, remain: r.qty - r.planned }))
        .filter((r) => (kind === 'all' ? true : kind === 'short' ? r.remain <= 0 : r.s.kind === kind))
        .sort((a, b) => sort === 'name' ? a.s.name.localeCompare(b.s.name, 'ja')
        : sort === 'remain' ? a.remain - b.remain
            : (a.s.made_date || '9999').localeCompare(b.s.made_date || '9999'));
    function adjust(s, d) {
        const before = Number(s.quantity) || 0;
        const q = Math.max(0, before + d);
        // 在庫0から増やした＝新しく作った、とみなして作成日を今日にする
        const made = before === 0 && q > 0 ? { made_date: today(), active: 'TRUE' } : {};
        store.upsert('stocks', { ...s, ...made, quantity: String(q) });
    }
    // 作るものリスト：予定に対して在庫が足りないストック（使い切りも含む）
    const t0 = today();
    const toMake = data.stocks
        .map((s) => {
        const need = plannedCount(data, s.id) - (Number(s.quantity) || 0);
        const first = data.menus
            .filter((m) => m.stock_id === s.id && m.date >= t0 && (m.eaten === 'planned' || !m.eaten))
            .map((m) => m.date).sort()[0];
        return { s, need, first };
    })
        .filter((r) => r.need > 0)
        .sort((a, b) => (a.first ?? '').localeCompare(b.first ?? ''));
    function made(s, n) {
        const before = Number(s.quantity) || 0;
        store.upsert('stocks', { ...s, quantity: String(before + n), made_date: today(), active: 'TRUE' });
        store.toast(`${s.name} を ${n}個 追加しました`);
    }
    return (_jsxs("div", { className: "content", children: [toMake.length > 0 && (_jsxs("div", { className: "card tomake", children: [_jsx("b", { children: "\u4F5C\u308B\u3082\u306E\u30EA\u30B9\u30C8" }), _jsx("span", { className: "muted", children: "\uFF08\u4E88\u5B9A\u306B\u5BFE\u3057\u3066\u5728\u5EAB\u304C\u8DB3\u308A\u306A\u3044\u5206\uFF09" }), toMake.map(({ s, need, first }) => (_jsxs("div", { className: "kv", children: [_jsxs("span", { children: [s.name, " ", _jsxs("b", { className: "neg", children: ["\u3042\u3068", need, "\u500B"] }), first && _jsxs(_Fragment, { children: [_jsx("br", {}), _jsxs("small", { className: "muted", children: ["\u6700\u521D\u306E\u4E88\u5B9A ", labelMD(first), first <= addDays(t0, 1) ? '（もうすぐ）' : ''] })] })] }), _jsxs("button", { className: "btn btn-sec", style: { padding: '4px 10px' }, onClick: () => made(s, need), children: ["\u4F5C\u3063\u305F\uFF08\uFF0B", need, "\uFF09"] })] }, s.id)))] })), _jsx("div", { className: "filters", children: [['all', 'すべて'], ['single', '単品'], ['homemade', '手作りミックス'], ['commercial', '市販品'], ['short', '残0以下']].map(([k, l]) => (_jsx("button", { className: kind === k ? 'on' : '', onClick: () => setKind(k), children: l }, k))) }), _jsxs("div", { className: "filters", children: [[['made', '作成日が古い順'], ['name', '名前順'], ['remain', '残が少ない順']].map(([k, l]) => (_jsx("button", { className: sort === k ? 'on' : '', onClick: () => setSort(k), children: l }, k))), _jsx("button", { className: showInactive ? 'on' : '', onClick: () => setShowInactive(!showInactive), children: "\u4F7F\u3044\u5207\u308A\u3082\u8868\u793A" })] }), rows.length === 0 && _jsx("p", { className: "muted center", style: { padding: 24 }, children: "\u30B9\u30C8\u30C3\u30AF\u304C\u3042\u308A\u307E\u305B\u3093\u3002\u53F3\u4E0A\u306E\u300C\uFF0B\u767B\u9332\u300D\u304B\u3089\u8FFD\u52A0\u3057\u3066\u304F\u3060\u3055\u3044\u3002" }), rows.map(({ s, qty, planned, remain }) => {
                const mi = madeInfo(s, stale);
                const t = stockTags(s, ings);
                const inactive = !(isTrue(s.active) || s.active === '');
                return (_jsxs("div", { className: "card", style: inactive ? { opacity: 0.5 } : remain < 0 ? { borderColor: '#e57368' } : undefined, children: [_jsxs("button", { className: "t", style: { width: '100%', textAlign: 'left' }, onClick: () => nav.go({ tab: 'stocks', edit: s.id }), children: [_jsx("b", { children: s.name }), t.isNew && _jsx("span", { className: "tag t-new", children: "NEW" }), t.allergens.filter((a) => a !== '魚').map((a) => _jsx("span", { className: "tag t-alg", children: a }, a)), _jsx("span", { className: `kind k-${s.kind}`, children: KIND_LABEL[s.kind] ?? s.kind }), _jsx("span", { className: "muted", children: "\u203A" })] }), _jsx("div", { className: "ings", children: stockIngredients(s, ings).map((i) => _jsx(IngredientPill, { ing: i }, i.id)) }), _jsxs("div", { className: "meta", children: [_jsxs("span", { children: [amountLabel(s), " \u00B7 ", _jsx("span", { className: mi.old ? 'old' : '', children: mi.label })] }), _jsxs("span", { className: "qty", children: ["\u4E88\u5B9A", planned, " ", _jsxs("span", { className: remain < 0 ? 'neg' : '', children: ["\u6B8B", remain] })] })] }), _jsxs("div", { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }, children: [_jsx("span", { className: "muted", children: "\u5728\u5EAB" }), _jsxs("span", { className: "stepper", children: [_jsx("button", { "aria-label": `${s.name}を1減らす`, onClick: () => adjust(s, -1), children: "\u2212" }), _jsxs("span", { children: [qty, "\u500B"] }), _jsx("button", { "aria-label": `${s.name}を1増やす`, onClick: () => adjust(s, 1), children: "\uFF0B" })] })] })] }, s.id));
            })] }));
}
const emptyStock = () => ({
    id: newId('stk'), name: '', kind: 'single', ingredient_ids: '', slots: '', amount: '', unit: 'g', quantity: '1',
    made_date: today(), stage_index: '', active: 'TRUE', note: '', updated_at: '', updated_by: '',
});
export function StockForm({ id }) {
    const data = useStore((s) => s.data);
    const nav = useNav();
    const ings = useMemo(() => ingredientMap(data), [data]);
    const original = id === 'new' ? null : data.stocks.find((s) => s.id === id) ?? null;
    const [f, setF] = useState(() => original ?? emptyStock());
    const [picker, setPicker] = useState(false);
    const [confirmDel, setConfirmDel] = useState(false);
    const [error, setError] = useState(null);
    const set = (k, v) => setF({ ...f, [k]: v });
    const picked = stockIngredients(f, ings);
    const slots = f.slots ? f.slots.split(',') : [];
    const tags = stockTags(f, ings);
    const nutLabels = [...new Set(picked.map((i) => i.nutrition).filter(Boolean))].map((n) => NUTRITION_LABEL[n]);
    function toggleSlot(s) {
        const next = slots.includes(s) ? slots.filter((x) => x !== s) : [...slots, s];
        set('slots', SLOTS.map((x) => x.key).filter((k) => next.includes(k)).join(','));
    }
    function save() {
        if (!f.name.trim())
            return setError('名称を入力してください');
        if (picked.length === 0)
            return setError('構成食材を1つ以上選んでください');
        store.upsert('stocks', { ...f, name: f.name.trim() });
        nav.go({ tab: 'stocks' });
    }
    function deactivate() {
        store.upsert('stocks', { ...f, active: 'FALSE', quantity: '0' });
        nav.go({ tab: 'stocks' });
    }
    function hardDelete() {
        if (original)
            store.remove('stocks', original.id);
        nav.go({ tab: 'stocks' });
    }
    const usedInMenus = original ? data.menus.some((m) => m.stock_id === original.id) : false;
    return (_jsxs("div", { className: "content form", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "sname", children: "\u540D\u79F0 *" }), _jsx("input", { id: "sname", className: "in", value: f.name, onChange: (e) => set('name', e.target.value), placeholder: "\u4F8B\uFF1A\u4EBA\u53C2\u7389\u306D\u304E\u3058\u3083\u304C" })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u7A2E\u985E *" }), _jsx(Radio, { value: f.kind, onChange: (v) => set('kind', v), options: ['single', 'homemade', 'commercial'].map((k) => ({ value: k, label: KIND_LABEL[k] })) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u69CB\u6210\u98DF\u6750 *\uFF08\u30BF\u30C3\u30D7\u3067\u8FFD\u52A0\u30FB\u524A\u9664\uFF09" }), _jsxs("button", { type: "button", className: "picked", style: { width: '100%' }, onClick: () => setPicker(true), children: [picked.length === 0 && _jsx("span", { className: "muted", style: { padding: 4 }, children: "\uFF0B\u98DF\u6750\u3092\u9078\u3076" }), picked.map((i) => _jsx("span", { className: "chip", style: { ...pillStyle(i) }, children: i.name }, i.id))] })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u4E3B\u306B\u4F7F\u3046\u67A0\uFF08\u8907\u6570\u53EF\uFF09" }), _jsx("div", { className: "radio", children: SLOTS.map((s) => (_jsx("button", { type: "button", className: slots.includes(s.key) ? 'on' : '', onClick: () => toggleSlot(s.key), children: s.label }, s.key))) })] }), _jsxs("div", { className: "two", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "samount", children: "1\u500B\u3042\u305F\u308A\u306E\u91CF" }), _jsx("input", { id: "samount", className: "in", inputMode: "decimal", value: f.amount, onChange: (e) => set('amount', e.target.value), placeholder: "15" })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "sunit", children: "\u5358\u4F4D" }), _jsx("select", { id: "sunit", className: "in", value: f.unit, onChange: (e) => set('unit', e.target.value), children: ['g', 'ml', '個', '小さじ', '大さじ', '耳かき'].map((u) => _jsx("option", { children: u }, u)) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "sqty", children: "\u5728\u5EAB\u6570 *" }), _jsx("input", { id: "sqty", className: "in", inputMode: "numeric", value: f.quantity, onChange: (e) => set('quantity', e.target.value.replace(/[^0-9]/g, '')) })] })] }), _jsxs("div", { className: "f", children: [_jsxs("label", { className: "lb", htmlFor: "smade", children: [f.kind === 'commercial' ? '購入日' : '作成日', " *"] }), _jsx("input", { id: "smade", className: "in", type: "date", value: f.made_date, onChange: (e) => set('made_date', e.target.value) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "snote", children: "\u30E1\u30E2" }), _jsx("input", { id: "snote", className: "in", value: f.note, onChange: (e) => set('note', e.target.value), placeholder: "\u4F8B\uFF1A\u3060\u3057\u5165\u308A" })] }), _jsx("div", { className: "sec", children: "\u81EA\u52D5\u5224\u5B9A" }), _jsxs("div", { className: "auto", children: ["\u6804\u990A\u533A\u5206\uFF1A", _jsx("b", { children: nutLabels.join(' ＋ ') || '-' }), _jsx("br", {}), "\u30A2\u30EC\u30EB\u30B2\u30F3\uFF1A", tags.allergens.join('・') || 'なし', _jsx("br", {}), "\u65B0\u98DF\u6750\uFF1A", tags.newNames.join('・') || 'なし', _jsx("br", {}), tags.dislike.length > 0 && _jsxs(_Fragment, { children: ["\u82E6\u624B\uFF1A", tags.dislike.join('・'), _jsx("br", {})] }), picked.some((i) => isTrue(i.solo_ng)) && _jsxs(_Fragment, { children: ["\u5358\u4F53NG\uFF1A", picked.filter((i) => isTrue(i.solo_ng)).map((i) => i.name).join('・'), picked.length > 1 ? '（ミックスなので OK）' : ''] })] }), error && _jsx("div", { className: "alerts", children: _jsx("div", { className: "a-err", children: error }) }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => nav.go({ tab: 'stocks' }), children: "\u30AD\u30E3\u30F3\u30BB\u30EB" }), _jsx("button", { className: "btn btn-pri", onClick: save, children: original ? '変更する' : '登録する' })] }), original && (_jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-danger", onClick: () => setConfirmDel(true), children: "\u4F7F\u3044\u5207\u308A\u30FB\u524A\u9664" }) })), _jsx("p", { className: "muted", style: { marginTop: 10 }, children: "\u203B \u5909\u66F4\u306F\u753B\u9762\u4E0B\u306E\u300C\u4FDD\u5B58\u300D\u3067\u30B9\u30D7\u30EC\u30C3\u30C9\u30B7\u30FC\u30C8\u306B\u53CD\u6620\u3055\u308C\u307E\u3059" }), picker && _jsx(IngredientPicker, { selected: f.ingredient_ids, onClose: () => setPicker(false), onChange: (v) => set('ingredient_ids', v) }), confirmDel && (_jsxs(Dialog, { onClose: () => setConfirmDel(false), children: [_jsx("h2", { children: f.name }), _jsx("p", { children: "\u300C\u4F7F\u3044\u5207\u308A\u300D\u306B\u3059\u308B\u3068\u4E00\u89A7\u304B\u3089\u96A0\u308C\u307E\u3059\uFF08\u732E\u7ACB\u306E\u5C65\u6B74\u306F\u6B8B\u308A\u307E\u3059\uFF09\u3002" }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-pri", onClick: deactivate, children: "\u4F7F\u3044\u5207\u308A\u306B\u3059\u308B" }) }), !usedInMenus && (_jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-danger", onClick: hardDelete, children: "\u5B8C\u5168\u306B\u524A\u9664\u3059\u308B" }) })), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-sec", onClick: () => setConfirmDel(false), children: "\u3084\u3081\u308B" }) })] }))] }));
}
function pillStyle(i) {
    const c = { carb: '#fff1bf', protein: '#ffd9d6', vitamin: '#d8f0d4' };
    return { background: c[i.nutrition] ?? '#eee', border: '1px solid rgba(0,0,0,.08)' };
}
function IngredientPicker({ selected, onChange, onClose }) {
    const data = useStore((s) => s.data);
    const [q, setQ] = useState('');
    const ids = selected ? selected.split(',') : [];
    const name = q.trim();
    const exact = data.ingredients.some((i) => i.name === name);
    function quickAdd(nutrition) {
        const id = newId('ing');
        store.upsert('ingredients', {
            id, name, nutrition, iron: 'FALSE', allergen: '', risk: nutrition === 'protein' ? 'mid' : 'low',
            status: 'untried', first_date: '', solo_ng: 'FALSE', preference: '', stages: '', stage_index: '',
            note: '', updated_at: '', updated_by: '',
        });
        onChange([...ids, id].join(','));
        setQ('');
    }
    const list = data.ingredients
        .filter((i) => i.name.includes(q.trim()))
        .sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)) || a.name.localeCompare(b.name, 'ja'));
    function toggle(id) {
        onChange((ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]).join(','));
    }
    return (_jsxs(Sheet, { onClose: onClose, children: [_jsx("h2", { children: "\u69CB\u6210\u98DF\u6750\u3092\u9078\u3076" }), _jsx("input", { className: "search", placeholder: "\u98DF\u6750\u540D\u3067\u691C\u7D22", value: q, onChange: (e) => setQ(e.target.value) }), _jsxs("div", { className: "list", children: [list.map((i) => (_jsxs("button", { className: `it${ids.includes(i.id) ? ' sel' : ''}`, onClick: () => toggle(i.id), children: [_jsx("span", { className: "sw", style: pillStyle(i) }), _jsxs("span", { className: "nm", children: [i.name, " ", i.status === 'untried' && _jsx("span", { className: "tag t-new", children: "\u672A\u98DF" }), i.allergen && ALLERGEN_LABEL[i.allergen] && _jsx("span", { className: "tag t-alg", children: ALLERGEN_LABEL[i.allergen] })] }), _jsx("span", { className: "st", children: ids.includes(i.id) ? '✓ 選択中' : '' })] }, i.id))), list.length === 0 && !name && _jsx("p", { className: "muted center", style: { padding: 12 }, children: "\u898B\u3064\u304B\u308A\u307E\u305B\u3093" })] }), name && !exact && (_jsxs("div", { className: "auto", style: { marginTop: 8 }, children: ["\u300C", name, "\u300D\u3092\u65B0\u3057\u3044\u98DF\u6750\uFF08\u672A\u98DF\uFF09\u3068\u3057\u3066\u8FFD\u52A0\uFF1A", _jsx("div", { className: "radio", style: { marginTop: 6 }, children: ['carb', 'protein', 'vitamin'].map((n) => (_jsx("button", { type: "button", onClick: () => quickAdd(n), children: NUTRITION_LABEL[n] }, n))) }), _jsx("span", { className: "muted", children: "\u9244\u5206\u30FB\u30A2\u30EC\u30EB\u30B2\u30F3\u306A\u3069\u306F\u300C\u98DF\u6750\u300D\u30BF\u30D6\u3067\u5F8C\u304B\u3089\u8A2D\u5B9A" })] })), _jsx("div", { className: "btnrow", children: _jsxs("button", { className: "btn btn-pri", onClick: onClose, children: ["\u6C7A\u5B9A\uFF08", ids.length, "\u54C1\uFF09"] }) })] }));
}
