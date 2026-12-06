// 自動配置（Phase 3）：定期食材（卵・小麦など）を前回からの間隔に合わせて週に配置する
import { addDays, diffDays, labelMD, weekDays } from './dates';
import { dayChecks, hasAllergen, lastAllergenDate, makeCtx, newFoodDates } from './checks';
import { newId } from './ids';
import { isTrue, mealsPerDay, stockIngredients } from './model';
import { parseStages, periodicRules } from './rules';
import { SLOTS } from './types';
/** 献立に入れるときの段階（段階管理の食材を含むなら、その食材の今の段階） */
export function stageFor(stock, ings) {
    for (const i of stockIngredients(stock, ings)) {
        if (parseStages(i.stages).length)
            return String(Number(i.stage_index) || 0);
    }
    return '';
}
export function autoPlace(data, weekStart, todayStr) {
    const days = weekDays(weekStart);
    const weekEnd = days[6];
    const removes = data.menus.filter((m) => m.source === 'auto' && !isTrue(m.locked) && m.eaten === 'planned' && m.date >= weekStart && m.date <= weekEnd && m.date >= todayStr);
    const removeIds = new Set(removes.map((m) => m.id));
    let menus = data.menus.filter((m) => !removeIds.has(m.id));
    const adds = [];
    const reports = [];
    const ctxOf = () => makeCtx({ ...data, menus });
    const baseCtx = ctxOf();
    // 在庫の残り（今日以降の予定を引いた数）
    const remain = new Map();
    for (const s of data.stocks) {
        const planned = menus
            .filter((m) => m.stock_id === s.id && m.date >= todayStr && m.eaten === 'planned')
            .reduce((a, m) => a + (Number(m.qty) || 1), 0);
        remain.set(s.id, (Number(s.quantity) || 0) - planned);
    }
    const rules = periodicRules(data).filter((r) => r.enabled && r.per_week > 0);
    for (const rule of rules) {
        const report = { rule, placed: [], existing: [], shortfall: 0, notes: [] };
        reports.push(report);
        const ctx0 = ctxOf();
        const allergenIngs = data.ingredients.filter((i) => i.allergen === rule.allergen && i.status !== 'ng');
        if (!allergenIngs.length) {
            report.notes.push('対象の食材が食材マスタにありません');
            continue;
        }
        const existing = days.filter((d) => hasAllergen(ctx0, d, rule.allergen));
        report.existing = existing;
        let count = existing.length;
        // 候補ストック（在庫あり・対象アレルゲンを含む・NG食材を含まない）
        const lastEaten = (ingId) => {
            let last = '';
            for (const m of menus) {
                const s = baseCtx.stocks.get(m.stock_id);
                if (s && m.eaten !== 'skipped' && s.ingredient_ids.split(',').includes(ingId) && m.date > last)
                    last = m.date;
            }
            return last;
        };
        const candidates = data.stocks
            .filter((s) => isTrue(s.active) || s.active === '')
            .map((s) => ({ s, list: stockIngredients(s, baseCtx.ings) }))
            .filter(({ list }) => list.some((i) => i.allergen === rule.allergen) && !list.some((i) => i.status === 'ng'))
            .map(({ s, list }) => {
            const target = list.find((i) => i.allergen === rule.allergen);
            const untried = target.status === 'untried' || !target.status;
            return { s, target, untried, last: lastEaten(target.id), single: list.length === 1 };
        })
            .sort((a, b) => Number(a.untried) - Number(b.untried) ||
            (rule.rotate ? a.last.localeCompare(b.last) : 0) ||
            Number(b.single) - Number(a.single) ||
            (a.s.made_date || '9999').localeCompare(b.s.made_date || '9999'));
        if (!candidates.length) {
            report.notes.push('在庫のあるストックがありません');
            report.shortfall = Math.max(0, rule.per_week - count);
            continue;
        }
        const last = lastAllergenDate(ctx0, rule.allergen, weekStart);
        let cursor = weekStart;
        if (last && addDays(last, rule.min_gap) > cursor)
            cursor = addDays(last, rule.min_gap);
        if (todayStr > cursor)
            cursor = todayStr;
        const taken = [...existing];
        while (count < rule.per_week && cursor <= weekEnd) {
            const d = cursor;
            cursor = addDays(cursor, 1);
            if (taken.some((t) => Math.abs(diffDays(t, d)) < rule.min_gap))
                continue;
            const n = mealsPerDay(data, d);
            const meals = rule.meal_no && rule.meal_no <= n ? [rule.meal_no] : Array.from({ length: n }, (_, i) => i + 1);
            let placed = null;
            outer: for (const c of candidates) {
                if ((remain.get(c.s.id) ?? 0) <= 0)
                    continue;
                for (const meal of meals) {
                    for (const slot of rule.slots) {
                        if (menus.some((m) => m.date === d && Number(m.meal_no) === meal && m.slot === slot))
                            continue;
                        const trial = {
                            id: newId('mnu'), date: d, meal_no: String(meal), slot, stock_id: c.s.id, qty: '1',
                            stage_index: stageFor(c.s, baseCtx.ings), source: 'auto', locked: 'FALSE', eaten: 'planned',
                            reaction: '', note: '', updated_at: '', updated_by: '',
                        };
                        const before = makeCtx({ ...data, menus });
                        const after = makeCtx({ ...data, menus: [...menus, trial] });
                        const a0 = dayChecks(before, d, newFoodDates(before));
                        const a1 = dayChecks(after, d, newFoodDates(after));
                        const errs = (xs) => xs.filter((x) => x.level === 'err').length;
                        const bad = (xs) => xs.filter((x) => ['dup', 'ng', 'new_day', 'new_count', 'solo'].includes(x.code)).length;
                        if (errs(a1) > errs(a0) || bad(a1) > bad(a0))
                            continue;
                        placed = trial;
                        break outer;
                    }
                }
            }
            if (placed) {
                menus = [...menus, placed];
                adds.push(placed);
                remain.set(placed.stock_id, (remain.get(placed.stock_id) ?? 0) - 1);
                taken.push(d);
                count++;
                report.placed.push({
                    date: d, meal: Number(placed.meal_no),
                    slot: SLOTS.find((s) => s.key === placed.slot).label,
                    stock: data.stocks.find((s) => s.id === placed.stock_id).name,
                });
            }
        }
        if (count < rule.per_week) {
            report.shortfall = rule.per_week - count;
            const anyStock = candidates.some((c) => (remain.get(c.s.id) ?? 0) > 0);
            report.notes.push(!anyStock ? '在庫が足りません'
                : todayStr > weekStart ? '今週の残りの日に、間隔・枠・新食材ルールを満たす日がありません'
                    : '間隔・空き枠・新食材ルールを満たす日が足りません');
        }
        if (last)
            report.notes.push(`前回：${labelMD(last)}`);
    }
    return { adds, removes, reports };
}
