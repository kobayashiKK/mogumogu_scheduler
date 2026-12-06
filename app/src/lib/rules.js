export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DEFAULT_PERIODIC = [
    { allergen: 'egg', label: '卵', per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'], meal_no: 1, enabled: true },
    { allergen: 'wheat', label: '小麦', per_week: 3, min_gap: 2, max_gap: 3, slots: ['staple'], meal_no: null, enabled: true },
    { allergen: 'milk', label: '乳', per_week: 2, min_gap: 3, max_gap: 4, slots: ['main', 'dessert'], meal_no: null, enabled: true },
    { allergen: 'soy', label: '大豆', per_week: 2, min_gap: 3, max_gap: 4, slots: ['main'], meal_no: null, enabled: true },
    { allergen: 'nuts', label: 'ナッツ', per_week: 1, min_gap: 6, max_gap: 7, slots: ['dessert', 'side'], meal_no: 1, enabled: true, rotate: true },
];
export const DEFAULT_NEW_FOOD = {
    by_weekday: { mon: 'any', tue: 'any', wed: 'any', thu: 'low_only', fri: 'any', sat: 'low_only', sun: 'none' },
    max_per_day: 1,
    meal_no: 1,
};
function json(data, key) {
    const v = data.settings.find((s) => s.key === key)?.value;
    if (!v)
        return null;
    try {
        return JSON.parse(v);
    }
    catch {
        return null;
    }
}
export function periodicRules(data) {
    const r = json(data, 'periodic_rules');
    if (!Array.isArray(r))
        return DEFAULT_PERIODIC;
    return r.map((x) => ({
        ...x,
        per_week: Number(x.per_week) || 0,
        min_gap: Math.max(1, Number(x.min_gap) || 1),
        max_gap: Math.max(1, Number(x.max_gap) || 7),
        slots: (x.slots?.length ? x.slots : ['main']),
        meal_no: x.meal_no ? Number(x.meal_no) : null,
        enabled: x.enabled !== false,
    }));
}
export function newFoodRules(data) {
    const r = json(data, 'new_food_rules');
    return {
        by_weekday: { ...DEFAULT_NEW_FOOD.by_weekday, ...(r?.by_weekday ?? {}) },
        max_per_day: Number(r?.max_per_day) || DEFAULT_NEW_FOOD.max_per_day,
        meal_no: Number(r?.meal_no) || DEFAULT_NEW_FOOD.meal_no,
    };
}
export function stageAdvanceCount(data) {
    const v = Number(data.settings.find((s) => s.key === 'stage_advance_count')?.value);
    return v > 0 ? v : 3;
}
export function parseStages(stages) {
    if (!stages)
        return [];
    try {
        const a = JSON.parse(stages);
        return Array.isArray(a) ? a.map(String) : [];
    }
    catch {
        return [];
    }
}
