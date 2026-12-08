// 1日チェックの「承認」。問題ないと判断した警告を日付ごとに覚えておく。
// settings シートに key = ack:YYYY-MM-DD、value = 承認したメッセージの JSON 配列で保存する。
// メッセージ（個数など）が変われば別の警告として扱い、承認は外れる。
import type { Alert } from './checks';
import type { AllData, Setting } from './types';

export const ACK_PREFIX = 'ack:';
const keyOf = (date: string) => ACK_PREFIX + date;

export function approvedMsgs(data: AllData, date: string): Set<string> {
  const v = data.settings.find((s) => s.key === keyOf(date))?.value;
  if (!v) return new Set();
  try {
    const a = JSON.parse(v);
    return new Set(Array.isArray(a) ? a.map(String) : []);
  } catch {
    return new Set();
  }
}

/** 承認できる警告か。在庫不足は作らないと解決しないので承認できない */
export function canApprove(a: Alert): boolean {
  return !(a.code === 'stock' && a.level === 'warn');
}

/** 警告を「未承認」と「承認済み」に分ける（承認できない警告は、以前の承認があっても未承認のまま） */
export function splitApproved(data: AllData, date: string, alerts: Alert[]): { open: Alert[]; approved: Alert[] } {
  const ok = approvedMsgs(data, date);
  const isOk = (a: Alert) => canApprove(a) && ok.has(a.msg);
  return { open: alerts.filter((a) => !isOk(a)), approved: alerts.filter(isOk) };
}

/**
 * 承認を付け外しした後の settings 行。承認が空になれば null（行を消す）。
 * current には今出ている警告を渡し、もう出ていない警告の承認は掃除する。
 */
export function nextAckRow(data: AllData, date: string, msg: string, on: boolean, current: Alert[]): Setting | null {
  const now = new Set(current.map((a) => a.msg));
  const set = new Set([...approvedMsgs(data, date)].filter((m) => now.has(m)));
  if (on) set.add(msg);
  else set.delete(msg);
  if (set.size === 0) return null;
  const cur = data.settings.find((s) => s.key === keyOf(date));
  return {
    key: keyOf(date), value: JSON.stringify([...set]), note: cur?.note ?? '1日チェックで承認した警告',
    updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '',
  };
}

export function ackKey(date: string): string {
  return keyOf(date);
}
