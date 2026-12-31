import { describe, expect, it } from 'vitest';
import { changeDetail, planUndo, planUndoAll, type UndoState } from './undo';
import type { AllData, Change } from './types';

type R = Record<string, string>;
const ing = (o: R): R => ({ id: 'i1', name: '豆腐', status: 'tried', first_date: '2026-11-01', preference: 'normal', updated_at: 't0', ...o });
const stk = (o: R): R => ({ id: 's1', name: '豆腐', ingredient_ids: 'i1', quantity: '4', made_date: '2026-12-01', batches: '2026-12-01:1,2026-12-05:3', active: 'TRUE', updated_at: 't0', ...o });
const mnu = (o: R): R => ({ id: 'm1', date: '2026-12-10', meal_no: '1', slot: 'main', stock_id: 's1', qty: '1', eaten: 'planned', updated_at: 't0', ...o });

function state(rows: { sheet: keyof AllData; before: R | null; after: R | null }[]): UndoState {
  const data: AllData = { ingredients: [], stocks: [], menus: [], meal_counts: [], settings: [] };
  const pending: Record<string, Change> = {};
  const origin: UndoState['origin'] = {};
  for (const r of rows) {
    const id = (r.after ?? r.before)!.id;
    const k = `${r.sheet}:${id}`;
    if (r.after) (data[r.sheet] as unknown as R[]).push(r.after);
    if (r.before && !r.after) pending[k] = { sheet: r.sheet, op: 'delete', row: r.before, base_updated_at: 't0' };
    else if (r.before || r.after) pending[k] = { sheet: r.sheet, op: 'upsert', row: r.after!, base_updated_at: r.before ? 't0' : undefined };
    if (r.before !== undefined) origin[k] = r.before;
  }
  return { data, pending, origin };
}

describe('保存前の変更の取り消し', () => {
  it('追加した献立を取り消すと、献立から消える', () => {
    const st = state([{ sheet: 'menus', before: null, after: mnu({}) }]);
    const p = planUndo(st, 'menus:m1');
    expect(p.next.data.menus).toEqual([]);
    expect(p.next.pending).toEqual({});
    expect(p.effects).toEqual([]);
  });
  it('変更した食材を取り消すと、元の内容に戻る（前→後も出せる）', () => {
    const st = state([{ sheet: 'ingredients', before: ing({}), after: ing({ preference: 'dislike' }) }]);
    expect(changeDetail(st.pending['ingredients:i1'], st.origin['ingredients:i1'], st.data)).toBe('好き嫌い：ふつう → 苦手');
    const p = planUndo(st, 'ingredients:i1');
    expect(p.next.data.ingredients[0].preference).toBe('normal');
    expect(p.next.pending).toEqual({});
  });
  it('削除を取り消すと、行が戻る', () => {
    const st = state([{ sheet: 'menus', before: mnu({}), after: null }]);
    const p = planUndo(st, 'menus:m1');
    expect(p.next.data.menus.map((m) => m.id)).toEqual(['m1']);
  });
  it('「食べた」の記録を取り消すと、在庫と はじめて食べた日 も戻す', () => {
    const st = state([
      { sheet: 'menus', before: mnu({}), after: mnu({ eaten: 'eaten' }) },
      { sheet: 'stocks', before: stk({}), after: stk({ quantity: '3', made_date: '2026-12-05', batches: '2026-12-05:3' }) },
      { sheet: 'ingredients', before: ing({ status: 'untried', first_date: '' }), after: ing({ status: 'tried', first_date: '2026-12-10' }) },
    ]);
    const p = planUndo(st, 'menus:m1');
    expect(p.effects).toHaveLength(2);
    expect(p.effects[0]).toBe('ストック 豆腐：在庫 3 → 4 に戻す');
    expect(p.next.pending).toEqual({});
    expect(p.next.data.stocks[0]).toMatchObject({ quantity: '4', made_date: '2026-12-01', batches: '2026-12-01:1,2026-12-05:3' });
    expect(p.next.data.ingredients[0]).toMatchObject({ status: 'untried', first_date: '' });
  });
  it('在庫を変えずにつけた記録を取り消しても、手で直した在庫はそのまま', () => {
    const st = state([
      { sheet: 'menus', before: mnu({}), after: mnu({ eaten: 'eaten', note: '［在庫は変えずに記録］' }) },
      { sheet: 'stocks', before: stk({}), after: stk({ quantity: '3', made_date: '2026-12-05', batches: '2026-12-05:3' }) },
      { sheet: 'ingredients', before: ing({ status: 'untried', first_date: '' }), after: ing({ status: 'tried', first_date: '2026-12-10' }) },
    ]);
    expect(changeDetail(st.pending['menus:m1'], st.origin['menus:m1'], st.data)).toBe('予定 → 完食・在庫は変えない');
    const p = planUndo(st, 'menus:m1');
    expect(p.next.data.stocks[0].quantity).toBe('3');
    expect(p.next.data.ingredients[0]).toMatchObject({ status: 'untried', first_date: '' });
    // 在庫の変更だけを取り消しても、記録は残る
    expect(planUndo(st, 'stocks:s1').next.data.menus[0].eaten).toBe('eaten');
  });
  it('在庫をほかにも変えていたら、記録の分だけ戻して在庫の変更は残す', () => {
    const st = state([
      { sheet: 'menus', before: mnu({}), after: mnu({ eaten: 'eaten' }) },
      { sheet: 'stocks', before: stk({}), after: stk({ quantity: '5', batches: '2026-12-05:3,2026-12-11:2', made_date: '2026-12-05' }) },
    ]);
    const p = planUndo(st, 'menus:m1');
    expect(Object.keys(p.next.pending)).toEqual(['stocks:s1']);
    expect(p.next.data.stocks[0].quantity).toBe('6');
  });
  it('在庫を取り消すと、その在庫を減らした「食べた」の記録も取り消す', () => {
    const st = state([
      { sheet: 'menus', before: mnu({}), after: mnu({ eaten: 'eaten' }) },
      { sheet: 'stocks', before: stk({}), after: stk({ quantity: '3' }) },
    ]);
    const p = planUndo(st, 'stocks:s1');
    expect(p.effects).toEqual(['献立 12/10（木） 1回目 主菜：豆腐 の記録も取り消す']);
    expect(p.next.pending).toEqual({});
    expect(p.next.data.menus[0].eaten).toBe('planned');
    expect(p.next.data.stocks[0].quantity).toBe('4');
  });
  it('変更前が分からない（古い版で溜めた）変更は、読み直して戻す', () => {
    const st = state([{ sheet: 'ingredients', before: ing({}), after: ing({ name: 'とうふ' }) }]);
    delete st.origin['ingredients:i1'];
    const p = planUndo(st, 'ingredients:i1');
    expect(p.needsReload).toBe(true);
    expect(p.next.pending).toEqual({});
  });
  it('すべて取り消す', () => {
    const st = state([
      { sheet: 'menus', before: null, after: mnu({}) },
      { sheet: 'ingredients', before: ing({}), after: ing({ preference: 'like' }) },
    ]);
    const p = planUndoAll(st);
    expect(p.next.pending).toEqual({});
    expect(p.next.data.menus).toEqual([]);
    expect(p.next.data.ingredients[0].preference).toBe('normal');
  });
});
