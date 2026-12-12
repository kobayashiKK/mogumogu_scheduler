import { describe, expect, it } from 'vitest';
import { mealText } from './copy';
import type { AllData } from './types';

const ing = (id: string, name: string, o: Record<string, string> = {}) => ({
  id, name, nutrition: 'carb', iron: 'FALSE', allergen: '', risk: 'low', status: 'tried', first_date: '2026-11-01', solo_ng: 'FALSE',
  preference: 'normal', stages: '', stage_index: '', note: '', updated_at: 'x', updated_by: '', ...o,
});
const stock = (id: string, name: string, ids: string, o: Record<string, string> = {}) => ({
  id, name, kind: 'single', ingredient_ids: ids, slots: '', amount: '', unit: 'g', quantity: '5', made_date: '2026-12-01',
  stage_index: '', active: 'TRUE', note: '', batches: '', updated_at: 'x', updated_by: '', ...o,
});
let n = 0;
const menu = (meal: number, slot: string, stock_id: string, o: Record<string, string> = {}) => ({
  id: `m${++n}`, date: '2026-12-12', meal_no: String(meal), slot, stock_id, qty: '1', stage_index: '', source: 'manual',
  locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: 'x', updated_by: '', ...o,
});

describe('mealText（献立のコピー）', () => {
  it('その回の献立を枠の順に、量・はじめて・食べた結果つきで書く', () => {
    const data = {
      ingredients: [ing('rice', '米'), ing('shi', 'しらす'), ing('kabu', 'かぶ', { status: 'untried', first_date: '' })],
      stocks: [stock('s1', '10倍がゆ', 'rice', { amount: '30' }), stock('s2', 'しらす', 'shi', { amount: '2', unit: '小さじ' }), stock('s3', 'かぶペースト', 'kabu')],
      menus: [
        menu(1, 'side', 's3'), menu(1, 'staple', 's1', { eaten: 'eaten' }), menu(1, 'main', 's2', { qty: '2' }),
        menu(2, 'staple', 's1'),
      ],
      meal_counts: [{ id: 'mc', start_date: '2026-01-01', meals_per_day: '2', note: '', updated_at: '', updated_by: '' }],
      settings: [],
    } as unknown as AllData;
    expect(mealText(data, '2026-12-12', 1)).toBe([
      '12/12（土） 1回目',
      '主食：10倍がゆ 1個 30g（完食）',
      '主菜：しらす 2個 小さじ4',
      '副菜：かぶペースト 1個（はじめて）',
    ].join('\n'));
  });
});
