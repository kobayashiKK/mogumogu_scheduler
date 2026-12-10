import { describe, expect, it } from 'vitest';
import { addBatch, addToNewest, changeQty, getBatches, setBatches } from './batches';
import type { Stock } from './types';

const stock = (o: Partial<Stock> = {}): Stock => ({
  id: 's', name: '5倍がゆ', kind: 'single', ingredient_ids: 'rice', slots: 'staple', amount: '30', unit: 'g', quantity: '2',
  made_date: '2026-12-03', stage_index: '', active: 'TRUE', note: '', updated_at: 'x', updated_by: '', ...o,
});

describe('作成日ごとの在庫', () => {
  it('batches がなければ作成日に在庫が全部あるとみなす（列がない・旧データ）', () => {
    expect(getBatches(stock())).toEqual([{ date: '2026-12-03', qty: 2 }]);
    expect(getBatches(stock({ quantity: '0' }))).toEqual([]);
  });

  it('作った分を足すと古い分は残り、作成日は古い方・在庫は合計になる', () => {
    const s = addBatch(stock(), '2026-12-10', 5);
    expect(s.quantity).toBe('7');
    expect(s.made_date).toBe('2026-12-03');
    expect(s.batches).toBe('2026-12-03:2,2026-12-10:5');
    // 同じ日はまとめる
    expect(addBatch(s, '2026-12-10', 1).batches).toBe('2026-12-03:2,2026-12-10:6');
  });

  it('食べた分は古い分から減り、使い切ると作成日が次の分に進む', () => {
    const s = addBatch(stock(), '2026-12-10', 5);
    const a = changeQty(s, -3);
    expect(a.batches).toBe('2026-12-10:4');
    expect(a.made_date).toBe('2026-12-10');
    expect(a.quantity).toBe('4');
    // 取り消しはいちばん古い分に戻す
    expect(changeQty(changeQty(s, -1), 1).batches).toBe('2026-12-03:2,2026-12-10:5');
  });

  it('全部使い切っても作成日は残す（作って使い切った＝仮ではない）', () => {
    const a = changeQty(stock(), -5);
    expect(a.quantity).toBe('0');
    expect(a.batches).toBe('');
    expect(a.made_date).toBe('2026-12-03');
  });

  it('個数が合わないときは、多ければ古い分から減らし、少なければ新しい分に足す', () => {
    const s = stock({ batches: '2026-12-03:2,2026-12-10:5', quantity: '7' });
    expect(getBatches({ ...s, quantity: '4' })).toEqual([{ date: '2026-12-10', qty: 4 }]);
    expect(getBatches({ ...s, quantity: '9' })).toEqual([{ date: '2026-12-03', qty: 2 }, { date: '2026-12-10', qty: 7 }]);
    expect(addToNewest(s, 1).batches).toBe('2026-12-03:2,2026-12-10:6');
  });

  it('日付なしの分は最後に並べ、壊れた値は無視する', () => {
    const s = setBatches(stock(), [{ date: '', qty: 1 }, { date: '2026-12-05', qty: 2 }]);
    expect(s.batches).toBe('2026-12-05:2,:1');
    expect(getBatches(stock({ batches: 'abc,2026-12-05:x', quantity: '2' }))).toEqual([{ date: '2026-12-03', qty: 2 }]);
  });
});
