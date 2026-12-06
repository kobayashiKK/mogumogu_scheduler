import { menuIngredients, newFoodDates } from './checks';
import { stockIngredients } from './model';
import { parseStages, stageAdvanceCount } from './rules';
const consumed = (e) => e === 'eaten' || e === 'partial';
export function applyRecords(ctx, inputs) {
    const nfd = newFoodDates(ctx);
    const stockDelta = new Map();
    const ingUpdates = new Map();
    const menus = [];
    for (const { menu, eaten, reaction } of inputs) {
        const was = consumed(menu.eaten);
        const now = consumed(eaten);
        const qty = Number(menu.qty) || 1;
        if (was !== now)
            stockDelta.set(menu.stock_id, (stockDelta.get(menu.stock_id) ?? 0) + (now ? -qty : qty));
        menus.push({ ...menu, eaten, reaction: now ? reaction : '' });
        if (!now)
            continue;
        for (const i of menuIngredients(ctx, menu)) {
            const isNewToday = nfd.get(i.id) === menu.date;
            if (!isNewToday)
                continue;
            const status = reaction === 'ng' ? 'ng' : reaction === 'watch' ? 'watching' : 'tried';
            const prev = ingUpdates.get(i.id);
            // 同じ記録の中で複数回ある場合は、より慎重な状態を残す（再記録なら上書き）
            const rank = { ng: 3, watching: 2, tried: 1 };
            const next = prev && rank[prev.status] > rank[status] ? prev.status : status;
            ingUpdates.set(i.id, { ...(prev ?? i), status: next, first_date: i.first_date || menu.date });
        }
    }
    const stocks = [];
    for (const [id, d] of stockDelta) {
        const s = ctx.stocks.get(id);
        if (!s || d === 0)
            continue;
        stocks.push({ ...s, quantity: String(Math.max(0, (Number(s.quantity) || 0) + d)) });
    }
    return { menus, stocks, ingredients: [...ingUpdates.values()] };
}
/** 今の段階を規定回数クリアした食材 */
export function stageSuggestions(ctx) {
    const need = stageAdvanceCount(ctx.data);
    const out = [];
    for (const i of ctx.data.ingredients) {
        const stages = parseStages(i.stages);
        const cur = Number(i.stage_index) || 0;
        if (stages.length < 2 || cur >= stages.length - 1 || i.status === 'ng')
            continue;
        const done = ctx.data.menus.filter((m) => {
            if (!(m.eaten === 'eaten' || m.eaten === 'partial') || m.reaction === 'ng' || m.reaction === 'watch')
                return false;
            if (m.stage_index === '' || Number(m.stage_index) !== cur)
                return false;
            const s = ctx.stocks.get(m.stock_id);
            return !!s && stockIngredients(s, ctx.ings).some((x) => x.id === i.id);
        }).length;
        if (done >= need)
            out.push({ ing: i, current: stages[cur], next: stages[cur + 1], done });
    }
    return out;
}
