import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Dialog } from '../components/ui';
import { today } from '../lib/dates';
import { newId } from '../lib/ids';
import { staleDays } from '../lib/model';
import { store, useStore } from '../lib/store';
import { RulesSettings } from './RulesSettings';
export function Settings() {
    const data = useStore((s) => s.data);
    const conn = useStore((s) => s.conn);
    const pending = useStore((s) => s.pending);
    const [addOpen, setAddOpen] = useState(false);
    const [mcDate, setMcDate] = useState(today());
    const [mcCount, setMcCount] = useState(2);
    const [confirmOut, setConfirmOut] = useState(false);
    const [userName, setUserName] = useState(conn?.user ?? '');
    const history = [...data.meal_counts].sort((a, b) => a.start_date.localeCompare(b.start_date));
    const stale = staleDays(data);
    const pendingCount = Object.keys(pending).length;
    function addCount() {
        const same = data.meal_counts.find((m) => m.start_date === mcDate);
        store.upsert('meal_counts', {
            id: same?.id ?? newId('mc'), start_date: mcDate, meals_per_day: String(mcCount), note: same?.note ?? '',
            updated_at: same?.updated_at ?? '', updated_by: same?.updated_by ?? '',
        });
        setAddOpen(false);
    }
    function setStale(v) {
        const cur = data.settings.find((s) => s.key === 'stale_days');
        store.upsert('settings', {
            key: 'stale_days', value: String(Math.max(1, v)), note: cur?.note ?? '作成から何日たったストックを「古い」と表示するか',
            updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '',
        });
    }
    return (_jsxs("div", { className: "content", children: [_jsx("div", { className: "sec", children: "\u98DF\u4E8B\u56DE\u6570\uFF08\u5C65\u6B74\uFF09" }), history.map((m) => (_jsxs("div", { className: "kv", children: [_jsxs("span", { children: [m.start_date.replace(/-/g, '/'), " \u301C"] }), _jsxs("span", { children: [_jsxs("b", { children: [m.meals_per_day, "\u56DE\u98DF"] }), history.length > 1 && (_jsx("button", { className: "muted", style: { marginLeft: 12 }, "aria-label": "\u3053\u306E\u5C65\u6B74\u3092\u524A\u9664", onClick: () => store.remove('meal_counts', m.id), children: "\u2715" }))] })] }, m.id))), history.length === 0 && _jsx("p", { className: "muted", children: "\u672A\u8A2D\u5B9A\uFF082\u56DE\u98DF\u3068\u3057\u3066\u8868\u793A\uFF09" }), _jsx("button", { style: { color: '#ff7a33', fontSize: 13, marginTop: 6 }, onClick: () => setAddOpen(true), children: "\uFF0B \u5207\u66FF\u3092\u8FFD\u52A0" }), _jsx("div", { className: "sec", children: "\u30B9\u30C8\u30C3\u30AF" }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u300C\u53E4\u3044\u300D\u3068\u8868\u793A\u3059\u308B\u65E5\u6570" }), _jsxs("span", { className: "stepper", children: [_jsx("button", { onClick: () => setStale(stale - 1), children: "\u2212" }), _jsxs("span", { children: [stale, "\u65E5"] }), _jsx("button", { onClick: () => setStale(stale + 1), children: "\uFF0B" })] })] }), _jsx(RulesSettings, {}), _jsx("div", { className: "sec", children: "\u5229\u7528\u8005" }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u540D\u524D\uFF08\u66F4\u65B0\u8005\u3068\u3057\u3066\u8A18\u9332\uFF09" }), _jsxs("span", { style: { display: 'flex', gap: 6 }, children: [_jsx("input", { className: "search", style: { width: 110, margin: 0 }, value: userName, onChange: (e) => setUserName(e.target.value) }), _jsx("button", { className: "btn btn-sec", style: { padding: '4px 10px' }, disabled: !userName.trim(), onClick: () => { store.setUser(userName.trim()); store.toast('名前を変更しました'); }, children: "\u5909\u66F4" })] })] }), _jsx("div", { className: "sec", children: "\u63A5\u7D9A" }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u30C7\u30FC\u30BF" }), _jsx("span", { children: conn?.url === 'demo' ? 'デモモード（この端末だけ）' : 'Google スプレッドシート' })] }), _jsxs("div", { className: "kv", children: [_jsx("span", { children: "\u8AAD\u8FBC\u6E08\u307F\u306E\u732E\u7ACB" }), _jsxs("span", { children: [data.menus.length, "\u4EF6"] })] }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => store.reload(false), children: "\u6700\u65B0\u3092\u8AAD\u307F\u8FBC\u3080" }), _jsx("button", { className: "btn btn-danger", onClick: () => setConfirmOut(true), children: "\u63A5\u7D9A\u3092\u89E3\u9664" })] }), _jsx("p", { className: "muted", style: { marginTop: 16 }, children: "\u3082\u3050\u3082\u3050\u30B9\u30B1\u30B8\u30E5\u30FC\u30E9\u30FC v0.3" }), addOpen && (_jsxs(Dialog, { onClose: () => setAddOpen(false), children: [_jsx("h2", { children: "\u98DF\u4E8B\u56DE\u6570\u306E\u5207\u66FF\u3092\u8FFD\u52A0" }), _jsxs("div", { className: "form", children: [_jsxs("div", { className: "f", children: [_jsx("label", { className: "lb", htmlFor: "mcdate", children: "\u958B\u59CB\u65E5" }), _jsx("input", { id: "mcdate", className: "in", type: "date", value: mcDate, onChange: (e) => setMcDate(e.target.value) })] }), _jsx("div", { className: "radio", children: [1, 2, 3].map((c) => (_jsxs("button", { className: mcCount === c ? 'on' : '', onClick: () => setMcCount(c), children: [c, "\u56DE\u98DF"] }, c))) })] }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => setAddOpen(false), children: "\u3084\u3081\u308B" }), _jsx("button", { className: "btn btn-pri", disabled: !mcDate, onClick: addCount, children: "\u8FFD\u52A0" })] })] })), confirmOut && (_jsxs(Dialog, { onClose: () => setConfirmOut(false), children: [_jsx("h2", { children: "\u63A5\u7D9A\u3092\u89E3\u9664\u3057\u307E\u3059\u304B\uFF1F" }), _jsx("p", { children: "\u3053\u306E\u7AEF\u672B\u304B\u3089 URL\u30FB\u5408\u8A00\u8449\u30FB\u30AD\u30E3\u30C3\u30B7\u30E5\u3092\u6D88\u3057\u307E\u3059\u3002\u30B9\u30D7\u30EC\u30C3\u30C9\u30B7\u30FC\u30C8\u306E\u30C7\u30FC\u30BF\u306F\u6D88\u3048\u307E\u305B\u3093\u3002" }), pendingCount > 0 && _jsx("div", { className: "alerts", children: _jsxs("div", { className: "a-warn", children: ["\u672A\u4FDD\u5B58\u306E\u5909\u66F4\u304C ", pendingCount, " \u4EF6\u3042\u308A\u307E\u3059\u3002\u89E3\u9664\u3059\u308B\u3068\u5931\u308F\u308C\u307E\u3059\u3002"] }) }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: () => setConfirmOut(false), children: "\u3084\u3081\u308B" }), _jsx("button", { className: "btn btn-danger", onClick: () => store.disconnect(), children: "\u89E3\u9664\u3059\u308B" })] })] }))] }));
}
