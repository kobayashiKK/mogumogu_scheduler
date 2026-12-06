import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useState } from 'react';
import { Sheet, StockChip } from '../components/ui';
import { newIngredientsOn } from '../lib/checks';
import { labelMD } from '../lib/dates';
import { menusOf, stockIngredients } from '../lib/model';
import { applyRecords } from '../lib/record';
import { store } from '../lib/store';
import { useCtx } from '../lib/useCtx';
export function EatenSheet({ date, meal, onClose }) {
    const { ctx, nfd } = useCtx();
    const menus = menusOf(ctx.data, date, meal);
    const news = newIngredientsOn(ctx, date, nfd);
    const [state, setState] = useState(() => Object.fromEntries(menus.map((m) => [m.id, {
            eaten: (m.eaten === 'planned' ? 'eaten' : m.eaten),
            reaction: (m.reaction || 'none'),
        }])));
    function set(id, patch) {
        setState({ ...state, [id]: { ...state[id], ...patch } });
    }
    function save() {
        const r = applyRecords(ctx, menus.map((m) => ({ menu: m, eaten: state[m.id].eaten, reaction: state[m.id].reaction })));
        r.menus.forEach((m) => store.upsert('menus', m));
        r.stocks.forEach((s) => store.upsert('stocks', s));
        r.ingredients.forEach((i) => store.upsert('ingredients', i));
        store.toast('記録しました');
        onClose();
    }
    const preview = applyRecords(ctx, menus.map((m) => ({ menu: m, eaten: state[m.id].eaten, reaction: state[m.id].reaction })));
    return (_jsxs(Sheet, { onClose: onClose, children: [_jsxs("h2", { children: [labelMD(date), " ", meal, "\u56DE\u76EE \u306E\u8A18\u9332"] }), menus.map((m) => {
                const s = ctx.stocks.get(m.stock_id);
                if (!s)
                    return null;
                const newNames = stockIngredients(s, ctx.ings).filter((i) => news.has(i.id)).map((i) => i.name);
                const st = state[m.id];
                const ate = st.eaten === 'eaten' || st.eaten === 'partial';
                return (_jsxs("div", { className: "card", style: newNames.length ? { borderColor: '#ff6a00' } : undefined, children: [_jsx(StockChip, { stock: s, ings: ctx.ings, isNew: newNames.length > 0, qty: Number(m.qty) || 1 }), _jsx("div", { className: "rx", children: [['eaten', '食べた'], ['partial', '少し残した'], ['skipped', '食べなかった']].map(([k, l]) => (_jsx("button", { className: st.eaten === k ? 'on' : '', onClick: () => set(m.id, { eaten: k }), children: l }, k))) }), newNames.length > 0 && ate && (_jsxs(_Fragment, { children: [_jsxs("div", { className: "muted", style: { margin: '8px 0 0' }, children: ["\u306F\u3058\u3081\u3066\u306E\u300C", newNames.join('・'), "\u300D\uFF1A\u53CD\u5FDC\u306F\uFF1F\uFF08\u5F8C\u304B\u3089\u5909\u66F4\u3067\u304D\u307E\u3059\uFF09"] }), _jsxs("div", { className: "rx", children: [_jsx("button", { className: st.reaction === 'none' ? 'on' : '', onClick: () => set(m.id, { reaction: 'none' }), children: "\u554F\u984C\u306A\u3057" }), _jsx("button", { className: st.reaction === 'watch' ? 'on-w' : '', onClick: () => set(m.id, { reaction: 'watch' }), children: "\u69D8\u5B50\u898B" }), _jsx("button", { className: st.reaction === 'ng' ? 'on-r' : '', onClick: () => set(m.id, { reaction: 'ng' }), children: "\u53CD\u5FDC\u3042\u308A(NG)" })] })] }))] }, m.id));
            }), _jsxs("div", { className: "auto", children: [preview.stocks.length === 0 && preview.ingredients.length === 0 && '在庫・食材の変更はありません', preview.stocks.map((s) => {
                        const before = ctx.stocks.get(s.id);
                        return _jsxs("div", { children: ["\u5728\u5EAB\uFF1A", s.name, " ", before.quantity, " \u2192 ", s.quantity] }, s.id);
                    }), preview.ingredients.map((i) => (_jsxs("div", { children: [i.name, "\uFF1A\u521D\u56DE\u65E5 ", i.first_date, "\u30FB", { tried: '既食', watching: '様子見', ng: 'NG（以後エラー表示）' }[i.status] ?? i.status] }, i.id)))] }), _jsxs("div", { className: "btnrow", children: [_jsx("button", { className: "btn btn-sec", onClick: onClose, children: "\u30AD\u30E3\u30F3\u30BB\u30EB" }), _jsx("button", { className: "btn btn-pri", onClick: save, children: "\u8A18\u9332\u3059\u308B" })] })] }));
}
