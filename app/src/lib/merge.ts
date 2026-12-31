// 未保存の変更を、スプレッドシートの最新データの上に載せ直す。
// 在庫は数の上書きではなく「何個増減したか」を最新の在庫に当て、ほかの人の増減と両方を反映する。
// ほかの列は、自分が変えた列だけを最新の行に当てる。
import { getBatches, rebaseBatches, setBatches } from './batches';
import { isEaten, isStockKept, usedQty, withStockKept } from './model';
import type { AllData, SheetName, Stock } from './types';
import { keyCol, originOf, pkey, sameRow, type Row, type UndoState } from './undo';

/** 変更前にアプリが見ていた在庫と、今のシートの在庫が違うストック */
export interface StockDiff {
  id: string;
  name: string;
  /** 変更前にアプリが見ていた数 */
  before: number;
  /** 今のシートの数 */
  sheet: number;
  /** 最後に更新した人。シートを手で直したとき（更新日時が同じ）は空 */
  by: string;
  /** 自分の増減（アプリに入力した分） */
  mine: number;
  /** 両方を反映した数 */
  result: number;
  /** 同じ回の「食べた」が、シート側でも記録済みだった */
  duplicated: boolean;
}

export interface MergeResult {
  next: UndoState;
  diffs: StockDiff[];
  /** 在庫のほかに、相手も更新していて一緒に合わせる行の数 */
  others: number;
}

const qtyOf = (s: Row) => getBatches(s as unknown as Stock).reduce((a, b) => a + b.qty, 0);
const sameStock = (a: Row, b: Row) =>
  JSON.stringify(getBatches(a as unknown as Stock)) === JSON.stringify(getBatches(b as unknown as Stock));

/** 最新の行に、自分が変えた列だけを当てる */
function mergeRow(cur: Row, from: Row, to: Row): Row {
  const out = { ...cur };
  for (const k of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (k === 'updated_at' || k === 'updated_by') continue;
    if ((from[k] ?? '') !== (to[k] ?? '')) out[k] = to[k] ?? '';
  }
  return out;
}

/** 献立の行。同じ回を相手がもう「食べた」にしていたら、在庫を減らしたかどうかは相手の記録に合わせる */
function mergeMenu(cur: Row, from: Row, to: Row): Row {
  const row = mergeRow(cur, from, to);
  return withStockKept(row, isEaten(row) && isStockKept(isEaten(cur) && !isEaten(from) ? cur : row));
}

/** 最新の在庫に自分の変更を当てる。個数・作成日の内訳は増減で、名前などは変えた列だけ */
function mergeStock(cur: Row, from: Row, to: Row, correction: number): Row {
  const row = { ...mergeRow(cur, from, to), quantity: cur.quantity, batches: cur.batches ?? '' };
  const list = rebaseBatches(cur as unknown as Stock, from as unknown as Stock, to as unknown as Stock, correction);
  const out = setBatches(row as unknown as Stock, list) as unknown as Row;
  // 片方が使い切りにしても、もう片方が作った分が残っていれば一覧に残す
  if (list.length && (cur.active !== 'FALSE' || to.active !== 'FALSE')) out.active = 'TRUE';
  return out;
}

export function mergeLatest(st: UndoState, latest: AllData, user: string): MergeResult {
  const data = { ...latest } as unknown as Record<SheetName, Row[]>;
  const find = (sheet: SheetName, id: string) => (latest[sheet] as unknown as Row[]).find((r) => r[keyCol(sheet)] === id);
  const next: UndoState = { data: data as unknown as AllData, pending: {}, origin: {} };
  const diffs: StockDiff[] = [];
  let others = 0;
  if (alreadySaved(st, find, user)) return { next, diffs, others };

  // 自分が「食べた」を変えた回で、シート側の記録も変わっていたら、相手がもう増減した分を二重にしない
  const corrections = new Map<string, number>();
  for (const [k, c] of Object.entries(st.pending)) {
    if (c.sheet !== 'menus' || c.op !== 'upsert') continue;
    const o = originOf(st, k);
    const cur = find('menus', c.row.id);
    if (o === undefined || !cur || !usedQty(o) === !usedQty(c.row)) continue;
    // 相手が在庫を変えずに記録した回は、在庫がもう実物に合っているので、自分の分も減らさない
    const d = (isStockKept(cur) && !isEaten(o) ? usedQty(c.row) : usedQty(cur)) - usedQty(o);
    if (d) corrections.set(c.row.stock_id, (corrections.get(c.row.stock_id) ?? 0) + d);
  }

  const put = (sheet: SheetName, id: string, row: Row | null) => {
    const k = keyCol(sheet);
    const list = data[sheet];
    if (!row) data[sheet] = list.filter((r) => r[k] !== id);
    else if (list.some((r) => r[k] === id)) data[sheet] = list.map((r) => (r[k] === id ? row : r));
    else data[sheet] = [...list, row];
  };

  const mergeOneStock = (id: string, cur: Row, from: Row, to: Row): Row => {
    const correction = corrections.get(id) ?? 0;
    const row = mergeStock(cur, from, to, correction);
    if (!sameStock(cur, from) || correction) {
      diffs.push({
        id, name: row.name, before: qtyOf(from), sheet: qtyOf(cur), by: cur.updated_at === from.updated_at ? '' : cur.updated_by ?? '',
        mine: qtyOf(to) - qtyOf(from), result: qtyOf(row), duplicated: correction > 0,
      });
    }
    return row;
  };

  for (const [k, c] of Object.entries(st.pending)) {
    const id = c.row[keyCol(c.sheet)];
    const cur = find(c.sheet, id);
    const o = originOf(st, k);
    let row = c.row;
    if (c.op === 'upsert' && cur && o) {
      row = c.sheet === 'stocks' ? mergeOneStock(id, cur, o, c.row) : (c.sheet === 'menus' ? mergeMenu : mergeRow)(cur, o, c.row);
      if (c.sheet !== 'stocks' && cur.updated_at !== o.updated_at) others++;
    }
    put(c.sheet, id, c.op === 'delete' ? null : row);
    if (c.op === 'upsert' && cur && sameRow(cur, row)) continue; // もうシートと同じ
    next.pending[k] = { ...c, row, base_updated_at: cur?.updated_at };
    next.origin[k] = cur ? { ...cur } : null;
  }

  // 自分の増減が差し引き 0 で未保存の在庫が無くても、相手の記録と重なった分は直す
  for (const id of corrections.keys()) {
    const k = pkey('stocks', id);
    const cur = find('stocks', id);
    const mine = (st.data.stocks as unknown as Row[]).find((s) => s.id === id);
    if (k in st.pending || !cur || !mine) continue;
    const row = mergeOneStock(id, cur, mine, mine);
    if (sameRow(cur, row)) continue;
    put('stocks', id, row);
    next.pending[k] = { sheet: 'stocks', op: 'upsert', row, base_updated_at: cur.updated_at };
    next.origin[k] = { ...cur };
  }
  return { next, diffs, others };
}

/**
 * 前回の保存は届いていたのに、返事だけ受け取れなかったか（未保存の変更が、すべて自分の名前でシートに入っている）。
 * このとき増減をもう一度当てると二重になる。
 */
function alreadySaved(st: UndoState, find: (sheet: SheetName, id: string) => Row | undefined, user: string): boolean {
  return Object.entries(st.pending).every(([k, c]) => {
    const cur = find(c.sheet, c.row[keyCol(c.sheet)]);
    if (c.op === 'delete') return !cur;
    return !!cur && cur.updated_by === user && cur.updated_at !== originOf(st, k)?.updated_at && sameRow(cur, c.row);
  });
}
