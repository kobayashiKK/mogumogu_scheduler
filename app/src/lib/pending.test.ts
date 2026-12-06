import { describe, expect, it } from 'vitest';
import { describePending } from './pending';
import type { AllData } from './types';

const data = {
  ingredients: [], menus: [], meal_counts: [], settings: [],
  stocks: [{ id: 's1', name: '人参' }],
} as unknown as AllData;

describe('describePending', () => {
  it('追加・変更・削除を見分け、シート順に並べる', () => {
    const lines = describePending({
      'settings:stale_days': { sheet: 'settings', op: 'upsert', row: { key: 'stale_days', value: '5' }, base_updated_at: 'x' },
      'stocks:s1': { sheet: 'stocks', op: 'upsert', row: { id: 's1', name: '人参', quantity: '3', active: 'TRUE' }, base_updated_at: 'x' },
      'menus:m1': { sheet: 'menus', op: 'upsert', row: { id: 'm1', date: '2026-12-07', meal_no: '1', slot: 'side', stock_id: 's1', eaten: 'planned' }, base_updated_at: '' },
      'menus:m2': { sheet: 'menus', op: 'delete', row: { id: 'm2', date: '2026-12-08', meal_no: '2', slot: 'main', stock_id: 'zz', eaten: 'eaten' }, base_updated_at: 'y' },
    }, data);
    expect(lines.map((l) => `${l.sheet}/${l.op}`)).toEqual(['menus/追加', 'menus/削除', 'stocks/変更', 'settings/変更']);
    expect(lines[0].text).toContain('1回目 副菜：人参');
    expect(lines[1].text).toContain('（完食）');
    expect(lines[2].text).toBe('人参（在庫3）');
    expect(lines[3].text).toBe('「古い」とみなす日数');
  });
});
