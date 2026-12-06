// データから画面表示用の情報を計算する（純粋関数）
import { diffDays, today } from './dates';
import { ALLERGEN_LABEL } from './types';
export const isTrue = (v) => String(v).toUpperCase() === 'TRUE';
export function ingredientMap(data) {
    return new Map(data.ingredients.map((i) => [i.id, i]));
}
export function stockMap(data) {
    return new Map(data.stocks.map((s) => [s.id, s]));
}
export function stockIngredients(stock, ings) {
    return stock.ingredient_ids
        .split(',')
        .map((id) => ings.get(id.trim()))
        .filter((x) => !!x);
}
const NUT_ORDER = ['carb', 'protein', 'vitamin'];
export function stockNutritions(stock, ings) {
    const set = new Set(stockIngredients(stock, ings).map((i) => i.nutrition).filter(Boolean));
    return NUT_ORDER.filter((n) => set.has(n));
}
const COLORS = { carb: '#fff1bf', protein: '#ffd9d6', vitamin: '#d8f0d4' };
const BORDERS = { carb: '#e8c34a', protein: '#e57368', vitamin: '#6cb563' };
/** 栄養区分の色（複数なら斜め塗り分け） */
export function nutritionStyle(nuts) {
    if (nuts.length === 0)
        return { background: '#f1f1f1', borderColor: '#ccc' };
    if (nuts.length === 1)
        return { background: COLORS[nuts[0]], borderColor: BORDERS[nuts[0]] };
    const step = 100 / nuts.length;
    const stops = nuts.map((n, i) => `${COLORS[n]} ${i * step}% ${(i + 1) * step}%`).join(', ');
    return { background: `linear-gradient(135deg, ${stops})`, borderColor: '#c49a6a' };
}
export function stockTags(stock, ings) {
    const list = stockIngredients(stock, ings);
    const newOnes = list.filter((i) => i.status === 'untried' || i.status === '');
    return {
        isNew: newOnes.length > 0,
        newNames: newOnes.map((i) => i.name),
        iron: list.some((i) => isTrue(i.iron)),
        allergens: [...new Set(list.map((i) => ALLERGEN_LABEL[i.allergen]).filter(Boolean))],
        dislike: list.filter((i) => i.preference === 'dislike').map((i) => i.name),
        ng: list.filter((i) => i.status === 'ng').map((i) => i.name),
    };
}
/** その日の食事回数（meal_counts の履歴から） */
export function mealsPerDay(data, date) {
    const rows = data.meal_counts
        .filter((m) => m.start_date && m.start_date <= date)
        .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
    const n = Number(rows[0]?.meals_per_day);
    return n >= 1 && n <= 3 ? n : 2;
}
export function menusOf(data, date, mealNo, slot) {
    return data.menus.filter((m) => m.date === date && (mealNo === undefined || Number(m.meal_no) === mealNo) && (slot === undefined || m.slot === slot));
}
/** 1回の食事の栄養3区分 */
export function mealNutrition(menus, stocks, ings) {
    const set = new Set();
    for (const m of menus) {
        const s = stocks.get(m.stock_id);
        if (s)
            stockNutritions(s, ings).forEach((n) => set.add(n));
    }
    return set;
}
/** 今日以降の献立（未記録）に入っている数 */
export function plannedCount(data, stockId) {
    const t = today();
    return data.menus
        .filter((m) => m.stock_id === stockId && m.date >= t && (m.eaten === 'planned' || !m.eaten))
        .reduce((sum, m) => sum + (Number(m.qty) || 1), 0);
}
export function staleDays(data) {
    const v = Number(data.settings.find((s) => s.key === 'stale_days')?.value);
    return v > 0 ? v : 7;
}
export function madeInfo(stock, stale) {
    if (!stock.made_date)
        return { label: '作成日なし', old: false };
    const days = diffDays(stock.made_date, today());
    const [, m, d] = stock.made_date.split('-').map(Number);
    const verb = stock.kind === 'commercial' ? '購入' : '作成';
    return { label: `${m}/${d}${verb}（${days <= 0 ? '今日' : `${days}日前`}）`, old: days >= stale };
}
export function amountLabel(stock, qty = 1) {
    const a = Number(stock.amount);
    if (!a)
        return `${qty}個`;
    const unit = stock.unit || 'g';
    if (unit === '個')
        return `${a * qty}個`;
    if (['小さじ', '大さじ', '耳かき'].includes(unit))
        return `${qty}個·${unit}${Math.round(a * qty * 10) / 10}`;
    return `${qty}個·${Math.round(a * qty * 10) / 10}${unit}`;
}
