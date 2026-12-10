import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPrompt } from './prompt';
import type { AllData, Ingredient, Menu, Stock } from './types';

const ing = (id: string, name: string, o: Partial<Ingredient> = {}): Ingredient => ({
  id, name, nutrition: 'vitamin', iron: 'FALSE', allergen: '', risk: 'low', status: 'tried', first_date: '', solo_ng: 'FALSE',
  preference: 'normal', stages: '', stage_index: '', note: '', updated_at: 'x', updated_by: '', ...o,
});
const stock = (id: string, name: string, ids: string, o: Partial<Stock> = {}): Stock => ({
  id, name, kind: 'single', ingredient_ids: ids, slots: 'side', amount: '1', unit: '個', quantity: '2', made_date: '2026-12-01',
  stage_index: '', active: 'TRUE', note: '', updated_at: 'x', updated_by: '', ...o,
});
const menu = (id: string, date: string, stock_id: string): Menu => ({
  id, date, meal_no: '1', slot: 'side', stock_id, qty: '1', stage_index: '', source: 'manual', locked: 'FALSE',
  eaten: 'planned', reaction: '', note: '', updated_at: 'x', updated_by: '',
});

function data(): AllData {
  return {
    ingredients: [
      ing('carrot', '人参'),
      ing('yolk', '卵黄', { nutrition: 'protein', allergen: 'egg', stages: JSON.stringify(['耳かき1', '小さじ1/2']), stage_index: '1' }),
      ing('eggplant', 'ナス', { status: 'untried' }),
      ing('fish', 'サバ', { status: 'ng', nutrition: 'protein' }),
    ],
    stocks: [
      stock('s_carrot', '人参ペースト', 'carrot'),
      stock('s_nasu', 'ナス煮', 'eggplant'),
      stock('s_draft', '野菜スープ', ''),
    ],
    menus: [menu('m1', '2026-12-08', 's_carrot')],
    meal_counts: [{ id: 'mc', start_date: '2026-11-01', meals_per_day: '2', note: '', updated_at: 'x', updated_by: '' }],
    settings: [
      { key: 'weaning_phase', value: 'late', note: '', updated_at: 'x', updated_by: '' },
      { key: 'stages_enabled', value: 'TRUE', note: '', updated_at: 'x', updated_by: '' },
    ],
  };
}

describe('AI に献立を相談する文章', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 7, 9)); });
  afterEach(() => vi.useRealTimers());

  it('期間・離乳期・ストック・食材・予定が入る', () => {
    const t = buildPrompt(data(), { start: '2026-12-08', days: 3, mode: 'empty', newFood: true });
    expect(t).toContain('12/8（火）〜12/10（木）（3日分）');
    expect(t).toContain('12/8（火）〜12/10（木）：1日2回食');
    expect(t).toContain('後期');
    expect(t).toContain('人参ペースト｜人参｜副菜｜1個｜1個｜2026-12-01'); // 期間中の予定1個を引いた残り
    expect(t).toContain('ナス煮【新食材：ナス】');
    expect(t).toContain('卵黄［今の段階：小さじ1/2］');
    expect(t).toContain('- ナス（リスク低・ビタミン・ミネラル）');
    expect(t).toContain('使わない（NG）：サバ');
    expect(t).toContain('- 野菜スープ');
    expect(t).toContain('12/8（火） 1回目 副菜：人参ペースト');
  });

  it('新しい食材を入れないときは未食の食材とそのストックを出さない', () => {
    const t = buildPrompt(data(), { start: '2026-12-08', days: 7, mode: 'all', newFood: false });
    expect(t).toContain('新しい食材は使わず');
    expect(t).not.toContain('ナス');
    expect(t).toContain('人参ペースト｜人参｜副菜｜1個｜2個'); // 全部考えるときは期間中の予定を引かない
  });
});
