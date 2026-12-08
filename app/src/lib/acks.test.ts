import { describe, expect, it } from 'vitest';
import { approvedMsgs, canApprove, nextAckRow, splitApproved } from './acks';
import type { Alert } from './checks';
import type { AllData } from './types';

const base = (): AllData => ({ ingredients: [], stocks: [], menus: [], meal_counts: [], settings: [] });
const A = (msg: string): Alert => ({ level: 'warn', code: 'dup', msg });

describe('1日チェックの承認', () => {
  it('承認したメッセージだけを承認済みに分ける', () => {
    const d = base();
    const row = nextAckRow(d, '2026-12-08', 'a', true, [A('a'), A('b')])!;
    d.settings.push(row);
    expect(row.key).toBe('ack:2026-12-08');
    const { open, approved } = splitApproved(d, '2026-12-08', [A('a'), A('b')]);
    expect(open.map((x) => x.msg)).toEqual(['b']);
    expect(approved.map((x) => x.msg)).toEqual(['a']);
    // 別の日には効かない
    expect(splitApproved(d, '2026-12-09', [A('a')]).open).toHaveLength(1);
  });

  it('取り消しで空になれば行を消す（null）、もう出ていない警告の承認は掃除する', () => {
    const d = base();
    d.settings.push({ key: 'ack:2026-12-08', value: JSON.stringify(['old', 'a']), note: '', updated_at: 'x', updated_by: '' });
    expect(nextAckRow(d, '2026-12-08', 'a', false, [A('a')])).toBeNull();
    const row = nextAckRow(d, '2026-12-08', 'b', true, [A('a'), A('b')])!;
    expect(JSON.parse(row.value)).toEqual(['a', 'b']);
    expect(row.updated_at).toBe('x');
  });

  it('在庫不足は承認できず、以前の承認があっても未承認のまま', () => {
    const d = base();
    const short: Alert = { level: 'warn', code: 'stock', msg: '在庫不足：x' };
    const plan: Alert = { level: 'info', code: 'stock', msg: '作る予定：x' };
    expect(canApprove(short)).toBe(false);
    expect(canApprove(plan)).toBe(true);
    d.settings.push({ key: 'ack:2026-12-08', value: JSON.stringify([short.msg]), note: '', updated_at: '', updated_by: '' });
    expect(splitApproved(d, '2026-12-08', [short]).open).toEqual([short]);
  });

  it('壊れた値は無視する', () => {
    const d = base();
    d.settings.push({ key: 'ack:2026-12-08', value: '{', note: '', updated_at: '', updated_by: '' });
    expect(approvedMsgs(d, '2026-12-08').size).toBe(0);
  });
});
