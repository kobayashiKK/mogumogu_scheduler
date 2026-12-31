import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AllData, Change, Stock } from './types';

// シートの代わり。api だけ差し替えて store の保存・読み直しの流れを確かめる
const h = vi.hoisted(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v), removeItem: (k: string) => mem.delete(k) });
  vi.stubGlobal('window', { setTimeout: () => 0, clearTimeout: () => {} });
  return { sheet: { stocks: [] as Record<string, string>[] }, sent: [] as unknown[][] };
});
vi.mock('./api', () => ({
  ApiError: class extends Error {},
  createApi: () => ({
    ping: async () => {},
    getMenus: async () => [],
    getAll: async (): Promise<AllData> => ({ ingredients: [], menus: [], meal_counts: [], settings: [], stocks: structuredClone(h.sheet.stocks) as never }),
    save: async (changes: Change[]) => {
      h.sent.push(changes);
      const saved = changes.map((c) => ({ sheet: c.sheet, row: { ...c.row, updated_at: `t${h.sent.length + 1}`, updated_by: 'パパ' } }));
      h.sheet.stocks = saved.map((s) => s.row);
      return { ok: true, saved, now: '' };
    },
  }),
}));

const { store } = await import('./store');
const { changeQty } = await import('./batches');
const qty = () => store.getState().data.stocks[0].quantity;
const eatOne = () => store.upsert('stocks', changeQty(store.getState().data.stocks[0] as Stock, -1));

describe('保存・更新のときの在庫数の確認', () => {
  beforeEach(async () => {
    h.sent.length = 0;
    h.sheet.stocks = [{ id: 's1', name: 'うどん', quantity: '5', made_date: '2026-12-01', batches: '2026-12-01:5', active: 'TRUE', updated_at: 't0', updated_by: 'ママ' }];
    await store.connect({ url: 'x', token: 'x', user: 'パパ' } as never);
    eatOne();
  });
  it('数が同じならそのまま保存する', async () => {
    await store.save();
    expect(h.sheet.stocks[0].quantity).toBe('4');
    expect(store.getState()).toMatchObject({ stockCheck: null, pending: {}, saving: false });
  });
  it('数が違えば確認を出して送らず、「両方を反映」で保存する', async () => {
    h.sheet.stocks[0] = { ...h.sheet.stocks[0], quantity: '3', batches: '2026-12-01:3', updated_at: 't1' };
    await store.save();
    expect(h.sent).toHaveLength(0);
    expect(store.getState().stockCheck?.result.diffs).toMatchObject([{ before: 5, sheet: 3, result: 2 }]);
    await store.acceptStockCheck();
    expect(h.sheet.stocks[0]).toMatchObject({ quantity: '2', batches: '2026-12-01:2' });
    expect(store.getState()).toMatchObject({ stockCheck: null, pending: {}, saving: false });
  });
  it('未保存があるまま更新しても確認を出し、「あとで」なら変えない', async () => {
    h.sheet.stocks[0] = { ...h.sheet.stocks[0], quantity: '3', batches: '2026-12-01:3', updated_at: 't1' };
    await store.reload(false);
    store.dismissStockCheck();
    expect(qty()).toBe('4');
    await store.reload(false);
    await store.acceptStockCheck();
    expect(qty()).toBe('2');
    expect(h.sent).toHaveLength(0);
    await store.save(); // もう最新に合わせてあるので確認は出ない
    expect(h.sheet.stocks[0].quantity).toBe('2');
  });
});
