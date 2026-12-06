import { describe, expect, it } from 'vitest';
import { addDays, weekStart } from './dates';
import { mealNutrition, mealsPerDay, stockNutritions, stockTags } from './model';
import type { AllData, Ingredient, Menu, Stock } from './types';

const ing = (id: string, nutrition: Ingredient['nutrition'], o: Partial<Ingredient> = {}): Ingredient => ({
  id, name: id, nutrition, iron: 'FALSE', allergen: '', risk: 'low', status: 'tried', first_date: '', solo_ng: 'FALSE',
  preference: 'normal', stages: '', stage_index: '', note: '', updated_at: '', updated_by: '', ...o,
});
const stock = (id: string, ids: string): Stock => ({
  id, name: id, kind: 'single', ingredient_ids: ids, slots: '', amount: '10', unit: 'g', quantity: '1', made_date: '',
  stage_index: '', active: 'TRUE', note: '', updated_at: '', updated_by: '',
});
const menu = (stock_id: string): Menu => ({
  id: stock_id, date: '2026-12-07', meal_no: '1', slot: 'main', stock_id, qty: '1', stage_index: '', source: 'manual',
  locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: '', updated_by: '',
});

const ings = new Map([
  ['rice', ing('rice', 'carb')],
  ['egg', ing('egg', 'protein', { allergen: 'egg', iron: 'TRUE', status: 'untried' })],
  ['carrot', ing('carrot', 'vitamin', { preference: 'dislike' })],
]);

describe('dates', () => {
  it('weekStart は月曜日', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // 日曜 → 前の月曜
    expect(weekStart('2026-12-07')).toBe('2026-12-07');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('model', () => {
  it('ミックスの栄養区分は構成食材から決まる', () => {
    expect(stockNutritions(stock('mix', 'carrot,rice'), ings)).toEqual(['carb', 'vitamin']);
  });
  it('タグ：新食材・鉄分・アレルゲン・苦手', () => {
    const t = stockTags(stock('s', 'egg,carrot'), ings);
    expect(t.isNew).toBe(true);
    expect(t.iron).toBe(true);
    expect(t.allergens).toEqual(['卵']);
    expect(t.dislike).toEqual(['carrot']);
  });
  it('1回の栄養3区分', () => {
    const stocks = new Map([['a', stock('a', 'rice')], ['b', stock('b', 'egg')]]);
    expect([...mealNutrition([menu('a'), menu('b')], stocks, ings)].sort()).toEqual(['carb', 'protein']);
  });
  it('食事回数は履歴の最新を使う', () => {
    const data = {
      meal_counts: [
        { id: '1', start_date: '2026-10-20', meals_per_day: '1', note: '', updated_at: '', updated_by: '' },
        { id: '2', start_date: '2026-11-30', meals_per_day: '2', note: '', updated_at: '', updated_by: '' },
      ],
    } as AllData;
    expect(mealsPerDay(data, '2026-11-29')).toBe(1);
    expect(mealsPerDay(data, '2026-11-30')).toBe(2);
    expect(mealsPerDay(data, '2026-10-01')).toBe(2); // 履歴より前は既定値
  });
});
