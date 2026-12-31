import { describe, expect, it } from 'vitest';
import { mergeLatest } from './merge';
import type { AllData, Change } from './types';
import type { UndoState } from './undo';

type R = Record<string, string>;
const stk = (o: R = {}): R => ({ id: 's1', name: 'うどん', ingredient_ids: 'i1', quantity: '5', made_date: '2026-12-01', batches: '2026-12-01:2,2026-12-05:3', active: 'TRUE', note: '', updated_at: 't0', updated_by: 'パパ', ...o });
const mnu = (o: R = {}): R => ({ id: 'm1', date: '2026-12-10', meal_no: '1', slot: 'staple', stock_id: 's1', qty: '1', eaten: 'planned', note: '', updated_at: 't0', updated_by: 'パパ', ...o });
const all = (stocks: R[], menus: R[] = []) => ({ ingredients: [], stocks, menus, meal_counts: [], settings: [] }) as unknown as AllData;

/** パパの端末：before を見て after に変えた（未保存） */
function local(rows: ['stocks' | 'menus', R | null, R][]): UndoState {
  const pending: Record<string, Change> = {};
  const origin: UndoState['origin'] = {};
  for (const [sheet, before, after] of rows) {
    pending[`${sheet}:${after.id}`] = { sheet, op: 'upsert', row: after, base_updated_at: before?.updated_at };
    origin[`${sheet}:${after.id}`] = before;
  }
  return { data: all(rows.filter((r) => r[0] === 'stocks').map((r) => r[2]), rows.filter((r) => r[0] === 'menus').map((r) => r[2])), pending, origin };
}
const ate1 = { quantity: '4', batches: '2026-12-01:1,2026-12-05:3' };
const mama = { updated_at: 't1', updated_by: 'ママ' };
const run = (st: UndoState, latest: AllData) => mergeLatest(st, latest, 'パパ');

describe('最新データとの突き合わせ', () => {
  it('相手の増減と自分の増減を両方反映する', () => {
    const r = run(local([['stocks', stk(), stk(ate1)]]), all([stk({ ...ate1, ...mama })]));
    expect(r.diffs).toEqual([{ id: 's1', name: 'うどん', before: 5, sheet: 4, by: 'ママ', mine: -1, result: 3, duplicated: false }]);
    expect(r.next.data.stocks[0]).toMatchObject({ quantity: '3', batches: '2026-12-05:3', made_date: '2026-12-05' });
    expect(r.next.pending['stocks:s1'].base_updated_at).toBe('t1');
    // 自分が作った分（＋2）と相手が食べた分（−1）
    const made = stk({ quantity: '7', batches: '2026-12-01:2,2026-12-05:3,2026-12-09:2' });
    const r2 = run(local([['stocks', stk(), made]]), all([stk({ ...ate1, ...mama })]));
    expect(r2.next.data.stocks[0]).toMatchObject({ quantity: '6', batches: '2026-12-01:1,2026-12-05:3,2026-12-09:2' });
  });
  it('シートを手で直した違い（更新日時が同じ）も見つける', () => {
    const r = run(local([['stocks', stk(), stk(ate1)]]), all([stk({ quantity: '3' })]));
    expect(r.diffs).toMatchObject([{ before: 5, sheet: 3, by: '', result: 2 }]);
  });
  it('在庫が同じなら確認を出さない', () => {
    const r = run(local([['stocks', stk(), stk(ate1)]]), all([stk()]));
    expect(r.diffs).toEqual([]);
    expect(r.next.data.stocks[0]).toMatchObject({ quantity: '4' });
  });
  it('2人が同じ回の「食べた」を記録しても二重に減らさない', () => {
    const st = local([['menus', mnu(), mnu({ eaten: 'eaten' })], ['stocks', stk(), stk(ate1)]]);
    const r = run(st, all([stk({ ...ate1, ...mama })], [mnu({ eaten: 'eaten', ...mama })]));
    expect(r.diffs).toMatchObject([{ sheet: 4, result: 4, duplicated: true }]);
    expect(r.next.pending).toEqual({}); // シートと同じになったので送るものはない
    // 自分は別の回も食べた：その分だけ減らす
    const st2 = local([['menus', mnu(), mnu({ eaten: 'eaten' })], ['menus', mnu({ id: 'm2', meal_no: '2' }), mnu({ id: 'm2', meal_no: '2', eaten: 'eaten' })],
      ['stocks', stk(), stk({ quantity: '3', batches: '2026-12-05:3' })]]);
    const r2 = run(st2, all([stk({ ...ate1, ...mama })], [mnu({ eaten: 'eaten', ...mama }), mnu({ id: 'm2', meal_no: '2' })]));
    expect(r2.next.data.stocks[0].quantity).toBe('3');
  });
  it('片方が在庫を変えずに記録していたら、同じ回でもう減らさず、印は相手の記録に合わせる', () => {
    const kept = { eaten: 'eaten', note: '［在庫は変えずに記録］' };
    // 相手が在庫を4に直して「変えない」で記録、自分は減らして記録
    const a = run(local([['menus', mnu(), mnu({ eaten: 'eaten' })], ['stocks', stk(), stk(ate1)]]), all([stk({ ...ate1, ...mama })], [mnu({ ...kept, ...mama })]));
    expect(a.next.data.stocks[0].quantity).toBe('4');
    expect(a.next.data.menus[0].note).toBe(kept.note);
    // 相手が減らして記録、自分は「変えない」で記録
    const b = run(local([['menus', mnu(), mnu(kept)]]), all([stk({ ...ate1, ...mama })], [mnu({ eaten: 'eaten', ...mama })]));
    expect(b.next.data.stocks[0].quantity).toBe('4');
    expect(b.next.data.menus[0].note).toBe('');
    // 相手がまだ記録していなければ、自分の印を残す
    const c = run(local([['menus', mnu(), mnu(kept)]]), all([stk()], [mnu()]));
    expect(c.next.data.menus[0].note).toBe(kept.note);
  });
  it('在庫0のまま2人が「食べた」を記録しても、在庫は増えない', () => {
    const zero = { quantity: '0', batches: '' };
    const st = local([['menus', mnu(), mnu({ eaten: 'eaten' })], ['stocks', stk(zero), stk(zero)]]);
    const r = run(st, all([stk({ ...zero, ...mama })], [mnu({ eaten: 'eaten', ...mama })]));
    expect(r.next.data.stocks[0].quantity).toBe('0');
  });
  it('前回の保存が届いていたら重ねない。相手が同じ数にしていたら両方を反映する', () => {
    const st = local([['stocks', stk(), stk(ate1)]]);
    const mine = run(st, all([stk({ ...ate1, updated_at: 't1', updated_by: 'パパ' })]));
    expect(mine.diffs).toEqual([]);
    expect(mine.next.pending).toEqual({});
    expect(mine.next.data.stocks[0].quantity).toBe('4');
    expect(run(st, all([stk({ ...ate1, ...mama })])).next.data.stocks[0].quantity).toBe('3');
  });
  it('0より小さくしない。使い切りにしても相手が作った分は残す', () => {
    const used = stk({ quantity: '0', batches: '', active: 'FALSE' });
    const st = local([['stocks', stk(), used]]);
    expect(run(st, all([stk({ ...ate1, ...mama })])).next.data.stocks[0]).toMatchObject({ quantity: '0', active: 'FALSE' });
    const more = stk({ quantity: '8', batches: '2026-12-01:2,2026-12-05:3,2026-12-09:3', ...mama });
    expect(run(st, all([more])).next.data.stocks[0]).toMatchObject({ quantity: '3', batches: '2026-12-09:3', active: 'TRUE' });
  });
  it('在庫以外は、自分が変えた列だけを最新の行に当てる', () => {
    const r = run(local([['menus', mnu(), mnu({ qty: '2' })]]), all([stk()], [mnu({ eaten: 'eaten', ...mama })]));
    expect(r.next.data.menus[0]).toMatchObject({ qty: '2', eaten: 'eaten' });
    expect(r.others).toBe(1);
  });
});
