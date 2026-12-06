import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useEffect, useState } from 'react';
import { Dialog } from './components/ui';
import { today } from './lib/dates';
import { useNav } from './lib/nav';
import { store, useStore } from './lib/store';
import { IngredientForm, IngredientList } from './screens/Ingredients';
import { MenuDay } from './screens/MenuDay';
import { MenuWeek } from './screens/MenuWeek';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { StockForm, StockList } from './screens/Stocks';
const TABS = [
    { key: 'menu', label: '献立', icon: '🍚' },
    { key: 'stocks', label: 'ストック', icon: '🧊' },
    { key: 'ingredients', label: '食材', icon: '🥕' },
    { key: 'settings', label: '設定', icon: '⚙️' },
];
export function App() {
    const conn = useStore((s) => s.conn);
    const loaded = useStore((s) => s.loaded);
    useEffect(() => {
        // 起動時に最新を取得（未保存の変更は残す）
        if (conn)
            void store.reload(false);
    }, [conn]);
    if (!conn)
        return _jsx(Setup, {});
    if (!loaded)
        return _jsx(Loading, {});
    return _jsx(Main, {});
}
function Loading() {
    const error = useStore((s) => s.error);
    return (_jsx("div", { className: "app", children: _jsx("div", { className: "loading", children: error ? (_jsxs(_Fragment, { children: [_jsx("div", { className: "alerts", children: _jsx("div", { className: "a-err", children: error }) }), _jsxs("div", { className: "btnrow", style: { padding: 16 }, children: [_jsx("button", { className: "btn btn-pri", onClick: () => store.reload(false), children: "\u518D\u8AAD\u307F\u8FBC\u307F" }), _jsx("button", { className: "btn btn-sec", onClick: () => store.disconnect(), children: "\u63A5\u7D9A\u3092\u3084\u308A\u76F4\u3059" })] })] })) : ('読み込み中…') }) }));
}
function Main() {
    const nav = useNav();
    const [date, setDate] = useState(today());
    const pending = useStore((s) => s.pending);
    const saving = useStore((s) => s.saving);
    const loading = useStore((s) => s.loading);
    const error = useStore((s) => s.error);
    const conflicts = useStore((s) => s.conflicts);
    const toast = useStore((s) => s.toast);
    const conn = useStore((s) => s.conn);
    const pendingCount = Object.keys(pending).length;
    useEffect(() => {
        const warn = (e) => {
            if (Object.keys(store.getState().pending).length)
                e.preventDefault();
        };
        window.addEventListener('beforeunload', warn);
        return () => window.removeEventListener('beforeunload', warn);
    }, []);
    const tab = nav.tab === 'week' ? 'menu' : nav.tab;
    let title = 'もぐもぐ献立';
    let body;
    let right = null;
    if (nav.tab === 'menu') {
        body = _jsx(MenuDay, { date: date, setDate: setDate });
        right = _jsx("button", { className: "btn-s", onClick: () => nav.go({ tab: 'week' }), children: "\u9031\u4E00\u89A7" });
    }
    else if (nav.tab === 'week') {
        title = '週一覧';
        body = _jsx(MenuWeek, { date: date, setDate: setDate, openDay: (d) => { setDate(d); nav.go({ tab: 'menu' }); } });
        right = _jsx("button", { className: "btn-s", onClick: () => nav.go({ tab: 'menu' }), children: "1\u65E5\u8868\u793A" });
    }
    else if (nav.tab === 'stocks') {
        if (nav.edit) {
            title = nav.edit === 'new' ? 'ストック登録' : 'ストック編集';
            body = _jsx(StockForm, { id: nav.edit }, nav.edit);
        }
        else {
            title = 'ストック';
            body = _jsx(StockList, {});
            right = _jsx("button", { className: "btn-s", onClick: () => nav.go({ tab: 'stocks', edit: 'new' }), children: "\uFF0B\u767B\u9332" });
        }
    }
    else if (nav.tab === 'ingredients') {
        if (nav.edit) {
            title = nav.edit === 'new' ? '食材登録' : '食材編集';
            body = _jsx(IngredientForm, { id: nav.edit }, nav.edit);
        }
        else {
            title = '食材';
            body = _jsx(IngredientList, {});
            right = _jsx("button", { className: "btn-s", onClick: () => nav.go({ tab: 'ingredients', edit: 'new' }), children: "\uFF0B\u8FFD\u52A0" });
        }
    }
    else {
        title = '設定';
        body = _jsx(Settings, {});
    }
    return (_jsxs("div", { className: "app", children: [_jsxs("div", { className: "appbar", children: [_jsxs("h1", { children: [title, conn?.url === 'demo' && _jsx("span", { style: { fontSize: 11, marginLeft: 6 }, children: "\u30C7\u30E2" })] }), loading && _jsx("span", { style: { fontSize: 11 }, children: "\u66F4\u65B0\u4E2D\u2026" }), right] }), error && (_jsx("div", { className: "alerts", style: { padding: '0 12px' }, children: _jsxs("div", { className: "a-err", onClick: () => store.clearError(), children: [error, "\uFF08\u30BF\u30C3\u30D7\u3067\u9589\u3058\u308B\uFF09"] }) })), body, !nav.edit && pendingCount > 0 && (_jsx("div", { className: "fab", children: _jsx("button", { className: "btn btn-pri", style: { flex: 1 }, disabled: saving || pendingCount === 0, onClick: () => store.save(), children: saving ? '保存中…' : _jsxs(_Fragment, { children: ["\u30B9\u30D7\u30EC\u30C3\u30C9\u30B7\u30FC\u30C8\u306B\u4FDD\u5B58", _jsx("span", { className: "badge", children: pendingCount })] }) }) })), _jsx("nav", { className: "tabbar", children: TABS.map((t) => (_jsxs("button", { className: tab === t.key ? 'on' : '', onClick: () => nav.go({ tab: t.key }), children: [_jsx("i", { children: t.icon }), t.label] }, t.key))) }), conflicts && (_jsxs(Dialog, { children: [_jsx("h2", { children: "\u307B\u304B\u306E\u4EBA\u304C\u5148\u306B\u66F4\u65B0\u3057\u3066\u3044\u307E\u3059" }), _jsxs("p", { style: { fontSize: 13 }, children: [[...new Set(conflicts.map((c) => c.updated_by))].join('・'), " \u3055\u3093\u304C\u540C\u3058\u30C7\u30FC\u30BF\u3092\u66F4\u65B0\u3057\u307E\u3057\u305F\uFF08", conflicts.length, "\u4EF6\uFF09\u3002"] }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-pri", onClick: () => store.reload(false).then(() => store.save()), children: "\u6700\u65B0\u3092\u8AAD\u307F\u8FBC\u3093\u3067\u81EA\u5206\u306E\u5909\u66F4\u3092\u53CD\u6620" }) }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-danger", onClick: () => store.reload(true), children: "\u81EA\u5206\u306E\u5909\u66F4\u3092\u6368\u3066\u3066\u6700\u65B0\u306B\u3059\u308B" }) }), _jsx("div", { className: "btnrow", children: _jsx("button", { className: "btn btn-sec", onClick: () => store.dismissConflicts(), children: "\u3042\u3068\u3067" }) })] })), toast && _jsx("div", { className: "toast", children: toast })] }));
}
