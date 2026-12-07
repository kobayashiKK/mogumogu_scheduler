import { describe, expect, it } from 'vitest';
import { buildReport, earliestDate } from './report';
import type { AllData, Ingredient, Menu, Stock } from './types';

const ing = (id: string, name: string, o: Partial<Ingredient> = {}): Ingredient => ({
  id, name, nutrition: 'vitamin', iron: 'FALSE', allergen: '', risk: 'low', status: 'tried', first_date: '', solo_ng: 'FALSE',
  preference: 'normal', stages: '', stage_index: '', note: '', updated_at: 'x', updated_by: '', ...o,
});
const stock = (id: string, ids: string): Stock => ({
  id, name: id, kind: 'single', ingredient_ids: ids, slots: 'side', amount: '1', unit: '個', quantity: '2', made_date: '',
  stage_index: '', active: 'TRUE', note: '', updated_at: 'x', updated_by: '',
});
const menu = (id: string, date: string, stock_id: string, eaten: Menu['eaten'] = 'eaten', meal = '1'): Menu => ({
  id, date, meal_no: meal, slot: 'side', stock_id, qty: '1', stage_index: '', source: 'manual', locked: 'FALSE',
  eaten, reaction: '', note: '', updated_at: 'x', updated_by: '',
});

function data(): AllData {
  return {
    ingredients: [
      ing('rice', '白米', { nutrition: 'carb', first_date: '2026-06-03', preference: 'like' }),
      ing('yolk', '卵黄', { nutrition: 'protein', allergen: 'egg', first_date: '2026-08-09' }),
      ing('carrot', '人参', { first_date: '' }), // 日付は献立の記録から
      ing('tomato', 'トマト', { first_date: '' }), // 日付が分からない
      ing('nasu', 'ナス', { status: 'untried' }),
      ing('fish', 'サバ', { nutrition: 'protein', status: 'ng', first_date: '2026-09-01' }),
    ],
    stocks: [stock('s_carrot', 'carrot'), stock('s_nasu', 'nasu'), stock('s_rice', 'rice')],
    menus: [],
    meal_counts: [{ id: 'm', start_date: '2026-08-20', meals_per_day: '2', note: '', updated_at: '', updated_by: '' }],
    settings: [],
  };
}

describe('きろく PDF の内容', () => {
  const menus = [
    menu('a', '2026-08-25', 's_carrot'), menu('b', '2026-08-25', 's_rice', 'partial', '2'),
    menu('c', '2026-08-26', 's_nasu', 'planned'), menu('d', '2026-08-27', 's_rice', 'skipped'),
  ];
  const r = buildReport(data(), menus, '2026-06-01', '2026-09-30');

  it('食べた食材だけを、はじめて食べた日の順に集める', () => {
    expect(r.foods.map((f) => f.name)).toEqual(['白米', '卵黄', '人参', 'サバ', 'トマト']);
    expect(r.foods.find((f) => f.name === '人参')!.first).toBe('2026-08-25');
    expect(r.byNut.protein.map((f) => f.name)).toEqual(['卵黄', 'サバ']);
    expect(r.undated.map((f) => f.name)).toEqual(['トマト']);
    expect(r.likes).toBe(1);
    expect(r.allergens).toEqual(['卵']);
    expect(r.meals).toBe(2); // 食べなかった・予定は数えない
  });

  it('年表は月ごとに、アレルゲンと食事回数の出来事も入れる', () => {
    expect(r.months.map((m) => m.key)).toEqual(['2026-06', '2026-07', '2026-08', '2026-09']);
    const aug = r.months.find((m) => m.key === '2026-08')!;
    expect(aug.foods.map((f) => f.name)).toEqual(['卵黄', '人参']);
    expect(aug.events).toEqual(['8/9 はじめての卵（卵黄）', '8/20 2回食スタート']);
  });

  it('カレンダーは食べた記録のある月だけ、月曜始まり', () => {
    expect(r.calendar.map((c) => c.key)).toEqual(['2026-08']);
    const c = r.calendar[0];
    expect(c.lead).toBe(5); // 2026/8/1 は土曜
    const d = c.days.find((x) => x.date === '2026-08-25')!;
    expect(d.meals).toEqual([{ no: 1, items: ['s_carrot'] }, { no: 2, items: ['s_rice'] }]);
    expect(d.news).toEqual(['人参']);
    expect(d.dots).toEqual(['vitamin', 'carb']);
  });

  it('期間より後にはじめて食べたものは入れない', () => {
    const r2 = buildReport(data(), [], '2026-06-01', '2026-07-31');
    expect(r2.foods.map((f) => f.name)).toEqual(['白米', 'トマト', '人参']); // 献立がなければ人参は日付なし
    expect(earliestDate(data(), '2026-12-01')).toBe('2026-06-03');
  });
});
