import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { amountLabel, nutritionStyle, stockNutritions, stockTags } from '../lib/model';
export function Sheet({ children, onClose }) {
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: "dim", onClick: onClose }), _jsxs("div", { className: "sheet", role: "dialog", children: [_jsx("div", { className: "grab" }), children] })] }));
}
export function Dialog({ children, onClose }) {
    return (_jsxs(_Fragment, { children: [_jsx("div", { className: "dim", onClick: onClose }), _jsx("div", { className: "dialog", role: "dialog", children: children })] }));
}
export function Tags({ stock, ings, isNew }) {
    const t = stockTags(stock, ings);
    const showNew = isNew ?? t.isNew;
    return (_jsxs(_Fragment, { children: [t.ng.length > 0 && _jsx("span", { className: "tag t-ng", children: "NG" }), showNew && _jsx("span", { className: "tag t-new", children: "NEW" }), t.dislike.length > 0 && _jsx("span", { className: "tag t-dis", children: "\u82E6\u624B" }), t.iron && _jsx("span", { className: "tag t-fe", children: "Fe" }), t.allergens.filter((a) => a !== '魚').map((a) => (_jsx("span", { className: "tag t-alg", children: a }, a)))] }));
}
export function StockChip({ stock, ings, qty, onClick, small, isNew, stage, auto, locked, eaten, }) {
    const nuts = stockNutritions(stock, ings);
    const t = stockTags(stock, ings);
    const showNew = isNew ?? t.isNew;
    const style = { ...nutritionStyle(nuts), ...(eaten === 'skipped' ? { opacity: 0.45, textDecoration: 'line-through' } : {}) };
    if (small) {
        return (_jsx("span", { className: `mini${showNew ? ' chip new' : ''}`, style: style, children: stock.name }));
    }
    return (_jsxs("button", { type: "button", className: `chip${showNew ? ' new' : ''}`, style: style, onClick: onClick, children: [eaten === 'eaten' && _jsx("span", { className: "tag t-ok", children: "\u2713" }), eaten === 'partial' && _jsx("span", { className: "tag t-ok", children: "\u25B3" }), stock.name, " ", _jsx(Tags, { stock: stock, ings: ings, isNew: showNew }), stage && _jsx("span", { className: "tag t-stage", children: stage }), auto && _jsx("span", { className: "tag t-auto", children: "\u81EA\u52D5" }), locked && _jsx("span", { className: "tag t-gray", children: "\u56FA\u5B9A" }), qty !== undefined && _jsx("small", { children: amountLabel(stock, qty) })] }));
}
export function NutritionSwatch({ nuts }) {
    return _jsx("span", { className: "sw", style: nutritionStyle(nuts) });
}
export function IngredientPill({ ing }) {
    const style = nutritionStyle(ing.nutrition ? [ing.nutrition] : []);
    return _jsx("span", { style: style, children: ing.name });
}
export function Radio({ value, options, onChange, }) {
    return (_jsx("div", { className: "radio", children: options.map((o) => (_jsx("button", { type: "button", className: o.value === value ? 'on' : '', onClick: () => onChange(o.value), children: o.label }, o.value))) }));
}
