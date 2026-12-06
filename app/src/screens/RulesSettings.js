import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Radio } from '../components/ui';
import { newFoodRules, periodicRules, stageAdvanceCount, WEEKDAY_KEYS } from '../lib/rules';
import { store, useStore } from '../lib/store';
import { SLOTS } from '../lib/types';
function saveSetting(key, value, note) {
    const cur = store.getState().data.settings.find((s) => s.key === key);
    store.upsert('settings', { key, value, note: cur?.note || note, updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '' });
}
function Stepper({ value, onChange, min = 0, unit = '' }) {
    return (_jsxs("span", { className: "stepper", children: [_jsx("button", { onClick: () => onChange(Math.max(min, value - 1)), children: "\u2212" }), _jsxs("span", { style: { minWidth: 44 }, children: [value, unit] }), _jsx("button", { onClick: () => onChange(value + 1), children: "\uFF0B" })] }));
}
const DOW_LABEL = ['日', '月', '火', '水', '木', '金', '土'];
const DAY_RULE_LABEL = { any: '可', low_only: '低のみ', none: '不可' };
const NEXT = { any: 'low_only', low_only: 'none', none: 'any' };
export function RulesSettings() {
    const data = useStore((s) => s.data);
    const rules = periodicRules(data);
    const nf = newFoodRules(data);
    const adv = stageAdvanceCount(data);
    const setRule = (i, patch) => {
        const next = rules.map((r, j) => (j === i ? { ...r, ...patch } : r));
        saveSetting('periodic_rules', JSON.stringify(next), '定期食材（自動配置）のルール');
    };
    const setNf = (patch) => saveSetting('new_food_rules', JSON.stringify({ ...nf, ...patch }), '新食材ルール（any=可 / low_only=リスク低のみ / none=不可）');
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: "sec", children: "\u5B9A\u671F\u98DF\u6750\uFF08\u81EA\u52D5\u914D\u7F6E\uFF09" }), rules.map((r, i) => (_jsxs("div", { className: "card", style: r.enabled ? undefined : { opacity: 0.55 }, children: [_jsxs("div", { className: "t", children: [_jsx("b", { children: r.label }), _jsx("button", { className: `kind ${r.enabled ? 'k-homemade' : ''}`, onClick: () => setRule(i, { enabled: !r.enabled }), children: r.enabled ? 'ON' : 'OFF' })] }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u9031\u306E\u56DE\u6570" }), _jsx(Stepper, { value: r.per_week, onChange: (v) => setRule(i, { per_week: v }), unit: "\u56DE" })] }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u6700\u4F4E\u3042\u3051\u308B\u65E5\u6570" }), _jsx(Stepper, { value: r.min_gap, min: 1, onChange: (v) => setRule(i, { min_gap: v }), unit: "\u65E5" })] }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u6700\u5927\u306E\u9593\u9694\uFF08\u8D85\u3048\u305F\u3089\u6CE8\u610F\uFF09" }), _jsx(Stepper, { value: r.max_gap, min: 1, onChange: (v) => setRule(i, { max_gap: v }), unit: "\u65E5" })] }), _jsx("div", { style: { fontSize: 12, color: '#888', margin: '6px 0 3px' }, children: "\u5165\u308C\u308B\u67A0" }), _jsx("div", { className: "radio", children: SLOTS.map((s) => (_jsx("button", { className: r.slots.includes(s.key) ? 'on' : '', onClick: () => {
                                const next = r.slots.includes(s.key) ? r.slots.filter((x) => x !== s.key) : [...r.slots, s.key];
                                if (next.length)
                                    setRule(i, { slots: SLOTS.map((x) => x.key).filter((k) => next.includes(k)) });
                            }, children: s.label }, s.key))) }), _jsx("div", { style: { fontSize: 12, color: '#888', margin: '6px 0 3px' }, children: "\u5165\u308C\u308B\u56DE" }), _jsx(Radio, { value: String(r.meal_no ?? ''), onChange: (v) => setRule(i, { meal_no: v ? Number(v) : null }), options: [{ value: '', label: '指定なし' }, { value: '1', label: '1回目' }, { value: '2', label: '2回目' }, { value: '3', label: '3回目' }] })] }, r.allergen))), _jsx("div", { className: "sec", children: "\u65B0\u98DF\u6750\u30EB\u30FC\u30EB" }), _jsx("div", { className: "muted", style: { marginBottom: 4 }, children: "\u30BF\u30C3\u30D7\u3067\u5207\u66FF\uFF1A\u53EF \u2192 \u4F4E\u306E\u307F\uFF08\u91CE\u83DC\u30FB\u679C\u7269\u30FB\u3044\u3082\uFF09\u2192 \u4E0D\u53EF" }), _jsx("div", { style: { display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }, children: [1, 2, 3, 4, 5, 6, 0].map((d) => {
                    const k = WEEKDAY_KEYS[d];
                    const v = nf.by_weekday[k];
                    const bg = v === 'any' ? '#e5f5e5' : v === 'low_only' ? '#fff3d6' : '#fde3e3';
                    return (_jsxs("button", { style: { background: bg, borderRadius: 7, padding: '6px 0', fontSize: 12 }, onClick: () => setNf({ by_weekday: { ...nf.by_weekday, [k]: NEXT[v] } }), children: [DOW_LABEL[d], _jsx("br", {}), DAY_RULE_LABEL[v]] }, k));
                }) }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "1\u65E5\u306E\u65B0\u98DF\u6750\u306E\u4E0A\u9650" }), _jsx(Stepper, { value: nf.max_per_day, min: 1, onChange: (v) => setNf({ max_per_day: v }), unit: "\u54C1" })] }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u65B0\u98DF\u6750\u3092\u5165\u308C\u308B\u56DE" }), _jsx(Stepper, { value: nf.meal_no, min: 1, onChange: (v) => setNf({ meal_no: Math.min(3, v) }), unit: "\u56DE\u76EE" })] }), _jsx("div", { className: "sec", children: "\u6BB5\u968E" }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u6B21\u306E\u6BB5\u968E\u3092\u63D0\u6848\u3059\u308B\u307E\u3067\u306E\u56DE\u6570" }), _jsx(Stepper, { value: adv, min: 1, onChange: (v) => saveSetting('stage_advance_count', String(v), '同じ段階を何回クリアしたら次段階を提案するか'), unit: "\u56DE" })] })] }));
}
