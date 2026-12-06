import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Dialog, Radio } from '../components/ui';
import { shortMD } from '../lib/dates';
import { newId } from '../lib/ids';
import { isTrue, nutritionStyle } from '../lib/model';
import { useNav } from '../lib/nav';
import { store, useStore } from '../lib/store';
import { ALLERGEN_LABEL, NUTRITION_LABEL, PREFERENCE_LABEL, STATUS_LABEL } from '../lib/types';
const RISK_LABEL = { low: '低', mid: '中', high: '高', '': '-' };
export function IngredientList() {
    const data = useStore((s) => s.data);
    const nav = useNav();
    const [q, setQ] = useState('');
    const [filter, setFilter] = useState('all');
    const list = data.ingredients
        .filter((i) => i.name.includes(q.trim()))
        .filter((i) => filter === 'all' ? true
        : filter === 'solo' ? isTrue(i.solo_ng)
            : filter === 'iron' ? isTrue(i.iron)
                : filter === 'dislike' ? i.preference === 'dislike'
                    : filter === 'untried' ? i.status === 'untried' || i.status === ''
                        : i.status === filter)
        .sort((a, b) => {
        const order = { carb: 0, protein: 1, vitamin: 2, '': 3 };
        return (order[a.nutrition] ?? 3) - (order[b.nutrition] ?? 3) || a.name.localeCompare(b.name, 'ja');
    });
    const counts = {
        tried: data.ingredients.filter((i) => i.status === 'tried').length,
        untried: data.ingredients.filter((i) => i.status === 'untried' || !i.status).length,
    };
    return (_jsxs("div", { className: "content", children: [_jsx("input", { className: "search", placeholder: "\u98DF\u6750\u540D\u3067\u691C\u7D22", value: q, onChange: (e) => setQ(e.target.value) }), _jsx("div", { className: "filters", children: [['all', 'すべて'], ['untried', '未食'], ['watching', '様子見'], ['ng', 'NG'], ['dislike', '苦手'], ['solo', '単体NG'], ['iron', '鉄分']].map(([k, l]) => (_jsx("button", { className: filter === k ? 'on' : '', onClick: () => setFilter(k), children: l }, k))) }), _jsxs("p", { className: "muted", children: ["\u65E2\u98DF ", counts.tried, "\u54C1 / \u672A\u98DF ", counts.untried, "\u54C1\u3000\u53F3\u7AEF\uFF1D\u65B0\u98DF\u6750\u306E\u30EA\u30B9\u30AF\uFF08\u4F4E\uFF1D\u91CE\u83DC\u30FB\u679C\u7269\u30FB\u3044\u3082\uFF1A\u6728\u30FB\u571F\u3082\u53EF\uFF09"] }), _jsxs("div", { className: "list", children: [list.map((i) => (_jsxs("button", { className: "it", onClick: () => nav.go({ tab: 'ingredients', edit: i.id }), children: [_jsx("span", { className: "sw", style: nutritionStyle(i.nutrition ? [i.nutrition] : []) }), _jsxs("span", { className: "nm", children: [i.name, ' ', (i.status === 'untried' || !i.status) && _jsx("span", { className: "tag t-new", children: "\u672A\u98DF" }), i.status === 'watching' && _jsx("span", { className: "tag", style: { background: '#f9a825' }, children: "\u69D8\u5B50\u898B" }), i.status === 'ng' && _jsx("span", { className: "tag t-ng", children: "NG" }), i.preference === 'dislike' && _jsx("span", { className: "tag t-dis", children: "\u82E6\u624B" }), isTrue(i.solo_ng) && _jsx("span", { className: "tag t-gray", children: "\u5358\u4F53NG" }), isTrue(i.iron) && _jsx("span", { className: "tag t-fe", children: "Fe" }), ALLERGEN_LABEL[i.allergen] && _jsx("span", { className: "tag t-alg", children: ALLERGEN_LABEL[i.allergen] }), _jsxs("small", { children: [STATUS_LABEL[i.status] ?? '未食', i.first_date && ` · 初回 ${shortMD(i.first_date)}`, !i.nutrition && ' · 栄養区分が未設定'] })] }), _jsx("span", { className: "st", children: RISK_LABEL[i.risk] ?? '-' })] }, i.id))), list.length === 0 && _jsx("p", { className: "muted center", style: { padding: 20 }, children: "\u8A72\u5F53\u3059\u308B\u98DF\u6750\u304C\u3042\u308A\u307E\u305B\u3093" })] })] }));
}
const emptyIngredient = () => ({
    id: newId('ing'), name: '', nutrition: '', iron: 'FALSE', allergen: '', risk: 'low', status: 'untried',
    first_date: '', solo_ng: 'FALSE', preference: '', stages: '', stage_index: '', note: '', updated_at: '', updated_by: '',
});
export function IngredientForm({ id }) {
    const data = useStore((s) => s.data);
    const nav = useNav();
    const original = id === 'new' ? null : data.ingredients.find((i) => i.id === id) ?? null;
    const [f, setF] = useState(() => original ?? emptyIngredient());
    const [error, setError] = useState(null);
    const [confirmDel, setConfirmDel] = useState(false);
    const set = (k, v) => setF({ ...f, [k]: v });
    const usedBy = original ? data.stocks.filter((s) => s.ingredient_ids.split(',').includes(original.id)) : [];
    let stages = [];
    try {
        stages = f.stages ? JSON.parse(f.stages) : [];
    }
    catch {
        stages = [];
    }
    const stageIdx = Number(f.stage_index) || 0;
    function save() {
        const name = f.name.trim();
        if (!name)
            return setError('食材名を入力してください');
        if (!f.nutrition)
            return setError('栄養区分を選んでください');
        if (data.ingredients.some((i) => i.name === name && i.id !== f.id))
            return setError('同じ名前の食材がすでにあります');
        store.upsert('ingredients', { ...f, name });
        nav.go({ tab: 'ingredients' });
    }
    function del() {
        if (original)
            store.remove('ingredients', original.id);
        nav.go({ tab: 'ingredients' });
    }
    return (_jsxs("div", { className: "content form", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "iname", children: "\u98DF\u6750\u540D *" }), _jsx("input", { id: "iname", className: "in", value: f.name, onChange: (e) => set('name', e.target.value) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u6804\u990A\u533A\u5206 *" }), _jsx(Radio, { value: f.nutrition, onChange: (v) => set('nutrition', v), options: ['carb', 'protein', 'vitamin'].map((k) => ({ value: k, label: NUTRITION_LABEL[k] })) })] }), _jsxs("div", { className: "two", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "ialg", children: "\u30A2\u30EC\u30EB\u30B2\u30F3" }), _jsxs("select", { id: "ialg", className: "in", value: f.allergen, onChange: (e) => set('allergen', e.target.value), children: [_jsx("option", { value: "", children: "\u306A\u3057" }), Object.entries(ALLERGEN_LABEL).map(([k, l]) => _jsx("option", { value: k, children: l }, k))] })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "irisk", children: "\u65B0\u98DF\u6750\u306E\u30EA\u30B9\u30AF" }), _jsxs("select", { id: "irisk", className: "in", value: f.risk, onChange: (e) => set('risk', e.target.value), children: [_jsx("option", { value: "low", children: "\u4F4E\uFF08\u91CE\u83DC\u30FB\u679C\u7269\u30FB\u3044\u3082\uFF09" }), _jsx("option", { value: "mid", children: "\u4E2D" }), _jsx("option", { value: "high", children: "\u9AD8" })] })] })] }), _jsxs("div", { className: "two", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "istatus", children: "\u72B6\u614B" }), _jsx("select", { id: "istatus", className: "in", value: f.status || 'untried', onChange: (e) => set('status', e.target.value), children: Object.entries(STATUS_LABEL).map(([k, l]) => _jsx("option", { value: k, children: l }, k)) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "ifirst", children: "\u521D\u3081\u3066\u98DF\u3079\u305F\u65E5" }), _jsx("input", { id: "ifirst", className: "in", type: "date", value: f.first_date, onChange: (e) => set('first_date', e.target.value) })] })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u597D\u304D\u5ACC\u3044\uFF08\u82E6\u624B\u306F\u5358\u54C1\u3067\u5165\u308C\u308B\u3068\u8B66\u544A\uFF09" }), _jsx(Radio, { value: f.preference, onChange: (v) => set('preference', v), options: ['like', 'normal', 'dislike', ''].map((k) => ({ value: k, label: PREFERENCE_LABEL[k] === '-' ? '未設定' : PREFERENCE_LABEL[k] })) })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", children: "\u30AA\u30D7\u30B7\u30E7\u30F3" }), _jsxs("div", { className: "radio", children: [_jsx("button", { type: "button", className: isTrue(f.iron) ? 'on' : '', onClick: () => set('iron', isTrue(f.iron) ? 'FALSE' : 'TRUE'), children: "\u9244\u5206\u304C\u591A\u3044" }), _jsx("button", { type: "button", className: isTrue(f.solo_ng) ? 'on' : '', onClick: () => set('solo_ng', isTrue(f.solo_ng) ? 'FALSE' : 'TRUE'), children: "\u5358\u4F53NG" })] })] }), _jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "inote", children: "\u30E1\u30E2" }), _jsx("input", { id: "inote", className: "in", value: f.note, onChange: (e) => set('note', e.target.value) })] }), stages.length > 0 && (_jsxs(_Fragment, { children: [_jsx("div", { className: "sec", children: "\u6BB5\u968E\uFF08\u91CF\u306E\u30B9\u30C6\u30C3\u30D7\u30A2\u30C3\u30D7\uFF09" }), stages.map((st, i) => (_jsxs("button", { type: "button", className: "kv", style: { width: '100%', fontWeight: i === stageIdx ? 'bold' : undefined, background: i === stageIdx ? '#e8f6f4' : undefined }, onClick: () => set('stage_index', String(i)), children: [_jsxs("span", { children: [i < stageIdx ? '✓' : i === stageIdx ? '▶' : '・', " ", i + 1, ". ", st] }), _jsx("span", { children: i === stageIdx ? '今の段階' : '' })] }, i))), _jsx("p", { className: "muted", style: { marginTop: 4 }, children: "\u30BF\u30C3\u30D7\u3067\u4ECA\u306E\u6BB5\u968E\u3092\u5909\u66F4\u3067\u304D\u307E\u3059" })] })), usedBy.length > 0 && (_jsxs(_Fragment, { children: [_jsx("div", { className: "sec", children: "\u3053\u306E\u98DF\u6750\u3092\u542B\u3080\u30B9\u30C8\u30C3\u30AF" }), _jsx("p", { style: { fontSize: 13 }, children: usedBy.map((s) => s.name).join('、') })] })), error && _jsx("div", { className: "alerts", children: _jsx("div", { className: "a-err", children: error }) }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => nav.go({ tab: 'ingredients' }), children: "\u30AD\u30E3\u30F3\u30BB\u30EB" }), _jsx("button", { className: "btn btn-pri", onClick: save, children: original ? '変更する' : '登録する' })] }), original && usedBy.length === 0 && (_jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-danger", onClick: () => setConfirmDel(true), children: "\u524A\u9664" }) })), confirmDel && (_jsxs(Dialog, { onClose: () => setConfirmDel(false), children: [_jsxs("h2", { children: ["\u300C", f.name, "\u300D\u3092\u524A\u9664\u3057\u307E\u3059\u304B\uFF1F"] }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => setConfirmDel(false), children: "\u3084\u3081\u308B" }), _jsx("button", { className: "btn btn-danger", onClick: del, children: "\u524A\u9664\u3059\u308B" })] })] }))] }));
}
