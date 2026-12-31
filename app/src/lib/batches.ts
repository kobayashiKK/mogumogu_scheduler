// 作成日ごとの在庫（ロット）。1つのストックの中に「12/3作成 2個・12/10作成 5個」のように持つ。
// stocks シートの batches 列に「YYYY-MM-DD:個数」をカンマ区切りで保存する（作成日が分からない分は「:個数」）。
// quantity は合計、made_date は残っている中でいちばん古い作成日（「古い」表示や並び順はこれを使う）。
// 献立はストック単位のまま。食べた分は古い作成日から減らす（先入れ先出し）。
import type { Stock } from './types';

export interface Batch {
  date: string;
  qty: number;
}

const byDate = (a: Batch, b: Batch) => (a.date || '9999').localeCompare(b.date || '9999');

function parse(v: string | undefined): Batch[] {
  if (!v) return [];
  return v.split(',').map((x) => {
    const i = x.lastIndexOf(':');
    return { date: x.slice(0, i).trim(), qty: Number(x.slice(i + 1)) || 0 };
  }).filter(valid);
}
const valid = (b: Batch) => b.qty > 0 && (b.date === '' || /^\d{4}-\d{2}-\d{2}$/.test(b.date));

/** 同じ日をまとめ、0個を除き、古い順に */
function normalize(list: Batch[]): Batch[] {
  const m = new Map<string, number>();
  for (const b of list) if (b.qty > 0) m.set(b.date, (m.get(b.date) ?? 0) + Math.floor(b.qty));
  return [...m.entries()].map(([date, qty]) => ({ date, qty })).sort(byDate);
}

/** 古い分から n 個減らす */
function takeOldest(list: Batch[], n: number): Batch[] {
  const out = list.map((b) => ({ ...b }));
  for (const b of out) {
    if (n <= 0) break;
    const t = Math.min(b.qty, n);
    b.qty -= t;
    n -= t;
  }
  return out.filter((b) => b.qty > 0);
}

/**
 * ストックの作成日ごとの在庫。batches 列が空（列がない・旧データ）なら「made_date に quantity 個」とみなす。
 * 合計が quantity と合わないとき（別の端末や手で個数だけ直したとき）は、多ければ古い分から減らし、少なければ新しい分に足す。
 */
export function getBatches(s: Stock): Batch[] {
  const qty = Math.max(0, Math.floor(Number(s.quantity) || 0));
  const list = normalize(parse(s.batches));
  if (!list.length) return qty > 0 ? [{ date: s.made_date ?? '', qty }] : [];
  const sum = list.reduce((a, b) => a + b.qty, 0);
  if (sum > qty) return takeOldest(list, sum - qty);
  if (sum < qty) list[list.length - 1].qty += qty - sum;
  return list;
}

/** 作成日ごとの在庫をストックに書き戻す（quantity・made_date・batches をそろえる） */
export function setBatches(s: Stock, list: Batch[]): Stock {
  const clean = normalize(list);
  const qty = clean.reduce((a, b) => a + b.qty, 0);
  return {
    ...s,
    quantity: String(qty),
    // 使い切ったら作成日は前のまま（作って使い切った＝仮ではない）
    made_date: clean.length ? clean[0].date : s.made_date,
    batches: clean.map((b) => `${b.date}:${b.qty}`).join(','),
  };
}

/** 新しく作った分を足す */
export function addBatch(s: Stock, date: string, n: number): Stock {
  return setBatches(s, [...getBatches(s), { date, qty: n }]);
}

/** 在庫を d 個増減する。減らすときは古い分から、戻すときはいちばん古い分に戻す */
export function changeQty(s: Stock, d: number): Stock {
  const list = getBatches(s);
  if (d < 0) return setBatches(s, takeOldest(list, -d));
  if (d === 0) return s;
  if (list.length) list[0] = { ...list[0], qty: list[0].qty + d };
  else list.push({ date: s.made_date ?? '', qty: d });
  return setBatches(s, list);
}

/** 個数だけを直す（ストック一覧の＋）：いちばん新しい分に足す */
export function addToNewest(s: Stock, d: number): Stock {
  const list = getBatches(s);
  if (!list.length) return setBatches(s, [{ date: s.made_date ?? '', qty: d }]);
  list[list.length - 1] = { ...list[list.length - 1], qty: list[list.length - 1].qty + d };
  return setBatches(s, list);
}

/**
 * from → to の増減を、最新の在庫 cur に当て直した作成日ごとの在庫。増えた分はその作成日に足し、
 * 減った分はその作成日から（足りなければ古い分から）減らす。0 より小さくはしない。
 * correction は増減に足す補正（同じ回の「食べた」が相手側でも記録済みのとき、その分を減らさないため）。
 */
export function rebaseBatches(cur: Stock, from: Stock, to: Stock, correction = 0): Batch[] {
  const diff = new Map<string, number>();
  for (const b of getBatches(from)) diff.set(b.date, -b.qty);
  for (const b of getBatches(to)) diff.set(b.date, (diff.get(b.date) ?? 0) + b.qty);
  const adds = normalize([...diff].map(([date, qty]) => ({ date, qty })));
  let cuts = normalize([...diff].map(([date, qty]) => ({ date, qty: -qty })));
  const total = (l: Batch[]) => l.reduce((a, b) => a + b.qty, 0);
  let back = Math.max(0, correction);
  let more = Math.max(0, -correction);
  // 在庫 0 で頭打ちになって減らせなかった分まで戻さない
  if (!getBatches(to).length) back = Math.min(back, total(cuts));
  const canceled = Math.min(back, total(cuts));
  cuts = takeOldest(cuts, canceled);
  back -= canceled;

  let list = normalize([...getBatches(cur), ...adds]);
  if (back > 0) list = list.length ? list.map((b, i) => (i ? b : { ...b, qty: b.qty + back })) : [{ date: cur.made_date ?? '', qty: back }];
  for (const c of cuts) {
    const hit = list.find((b) => b.date === c.date);
    const t = Math.min(hit?.qty ?? 0, c.qty);
    list = list.map((b) => (b === hit ? { ...b, qty: b.qty - t } : b));
    more += c.qty - t;
  }
  return normalize(takeOldest(list, more));
}
