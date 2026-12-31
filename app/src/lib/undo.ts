// 保存前の変更（pending）の取り消し。
// 変更を始める前の行（origin）を覚えておき、取り消すとその行に戻す。
// 「食べた」の記録は在庫と食材（はじめて食べた日）も一緒に変えるので、それも合わせて戻す。
import { changeQty } from './batches';
import { labelMD } from './dates';
import { isEaten, isStockKept, usedQty } from './model';
import type { AllData, Change, SheetName, Stock } from './types';
import { SLOTS } from './types';

export type Row = Record<string, string>;
/** key = sheet:id → 変更前の行（null＝もともと無かった行）。キーが無い＝分からない（古い版で溜めた変更） */
export type Origin = Record<string, Row | null>;

export interface UndoState {
  data: AllData;
  pending: Record<string, Change>;
  origin: Origin;
}

export interface UndoPlan {
  next: UndoState;
  /** 取り消す行のほかに、一緒に戻すもの（確認ダイアログに出す） */
  effects: string[];
  /** 変更前が分からない行があり、スプレッドシートから読み直す必要がある */
  needsReload: boolean;
}

export const keyCol = (sheet: SheetName) => (sheet === 'settings' ? 'key' : 'id');
export const pkey = (sheet: SheetName, id: string) => `${sheet}:${id}`;

const SKIP = new Set(['updated_at', 'updated_by']);

/** updated_at などを除いて同じ内容か（無い列は空として比べる） */
export function sameRow(a: Row, b: Row): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) if (!SKIP.has(k) && (a[k] ?? '') !== (b[k] ?? '')) return false;
  return true;
}

/** 変更前の行。追加なら null、分からなければ undefined */
export function originOf(st: UndoState, k: string): Row | null | undefined {
  if (k in st.origin) return st.origin[k];
  const c = st.pending[k];
  if (c && c.op === 'upsert' && !c.base_updated_at) return null;
  return undefined;
}

export function menuText(r: Row, data: AllData): string {
  const slot = SLOTS.find((s) => s.key === r.slot)?.label ?? r.slot;
  const stock = data.stocks.find((s) => s.id === r.stock_id)?.name ?? '（不明なストック）';
  return `${labelMD(r.date)} ${r.meal_no}回目 ${slot}：${stock}`;
}

class Draft {
  data: AllData;
  pending: Record<string, Change>;
  origin: Origin;
  effects: string[] = [];
  needsReload = false;

  constructor(private base: UndoState) {
    this.data = { ...base.data };
    this.pending = { ...base.pending };
    this.origin = { ...base.origin };
  }

  private list(sheet: SheetName): Row[] {
    return this.data[sheet] as unknown as Row[];
  }

  private put(sheet: SheetName, id: string, row: Row | null) {
    const k = keyCol(sheet);
    const rest = this.list(sheet).filter((r) => r[k] !== id);
    const cur = this.list(sheet).findIndex((r) => r[k] === id);
    let next: Row[];
    if (!row) next = rest;
    else if (cur >= 0) next = this.list(sheet).map((r) => (r[k] === id ? row : r));
    else next = [...rest, row];
    (this.data as unknown as Record<string, Row[]>)[sheet] = next;
  }

  row(sheet: SheetName, id: string): Row | undefined {
    return this.list(sheet).find((r) => r[keyCol(sheet)] === id);
  }

  /** 変更前の行に戻して、未保存の変更から外す */
  revert(k: string) {
    const c = this.pending[k];
    if (!c) return;
    const o = originOf({ data: this.data, pending: this.pending, origin: this.origin }, k);
    const id = c.row[keyCol(c.sheet)];
    delete this.pending[k];
    delete this.origin[k];
    if (o === undefined) this.needsReload = true; // 変更前が分からない：読み直しで戻す
    else this.put(c.sheet, id, o);
  }

  /** 行を一部だけ戻す。変更前と同じになったら未保存の変更から外す */
  adjust(sheet: SheetName, row: Row) {
    const k = pkey(sheet, row[keyCol(sheet)]);
    const o = this.origin[k];
    if (o && sameRow(o, row)) {
      this.revert(k);
      return;
    }
    this.put(sheet, row[keyCol(sheet)], row);
    this.pending[k] = { ...this.pending[k], row };
  }

  /** 献立の「食べた」の変化で一緒に変わった在庫・食材を戻す */
  undoMenuEffects(k: string) {
    const c = this.base.pending[k];
    if (!c || c.sheet !== 'menus' || c.op !== 'upsert') return;
    const o = originOf(this.base, k);
    if (o === undefined) return;
    const now = usedQty(c.row) > 0;
    const qty = Number(c.row.qty) || 1;

    const sk = pkey('stocks', c.row.stock_id);
    const s = usedQty(o) > 0 !== now && this.pending[sk] && this.row('stocks', c.row.stock_id);
    if (s) {
      let ns = changeQty(s as unknown as Stock, now ? qty : -qty) as unknown as Row;
      const so = this.origin[sk];
      // 個数が元どおりなら、作成日の内訳も元に戻す（古い分から減らした分を正確に戻すため）
      if (so && Number(ns.quantity) === Number(so.quantity)) ns = { ...ns, batches: so.batches ?? '', made_date: so.made_date ?? '' };
      this.effects.push(`ストック ${s.name}：在庫 ${Number(s.quantity) || 0} → ${Number(ns.quantity) || 0} に戻す`);
      this.adjust('stocks', ns);
    }

    if (!isEaten(c.row) || isEaten(o)) return;
    const ids = (this.row('stocks', c.row.stock_id)?.ingredient_ids ?? '').split(',').filter(Boolean);
    for (const id of ids) {
      const ik = pkey('ingredients', id);
      const i = this.pending[ik] && this.row('ingredients', id);
      const io = this.origin[ik];
      if (!i || !io || io.first_date || i.first_date !== c.row.date) continue;
      this.effects.push(`食材 ${i.name}：はじめて食べた日・状態を戻す`);
      this.adjust('ingredients', { ...i, first_date: io.first_date ?? '', status: io.status ?? '' });
    }
  }

  result(): UndoPlan {
    return { next: { data: this.data, pending: this.pending, origin: this.origin }, effects: this.effects, needsReload: this.needsReload };
  }
}

/** 1 件を取り消す計画（実際に反映するのは呼び出し側） */
export function planUndo(st: UndoState, k: string): UndoPlan {
  const d = new Draft(st);
  const c = st.pending[k];
  if (!c) return d.result();
  if (c.sheet === 'menus') d.undoMenuEffects(k);
  if (c.sheet === 'stocks') {
    // 在庫を戻すなら、その在庫を変えた「食べた」の記録も取り消す
    for (const [mk, m] of Object.entries(st.pending)) {
      if (m.sheet !== 'menus' || m.op !== 'upsert' || m.row.stock_id !== c.row.id) continue;
      const o = originOf(st, mk);
      if (o === undefined || usedQty(o) > 0 === usedQty(m.row) > 0) continue;
      d.effects.push(`献立 ${menuText(m.row, st.data)} の記録も取り消す`);
      d.undoMenuEffects(mk);
      d.revert(mk);
    }
    d.effects = d.effects.filter((e) => !e.startsWith('ストック '));
  }
  d.revert(k);
  return d.result();
}

/** すべて取り消す */
export function planUndoAll(st: UndoState): UndoPlan {
  const d = new Draft(st);
  for (const k of Object.keys(st.pending)) d.revert(k);
  return d.result();
}

// ───────── 明細の「前 → 後」 ─────────
const EATEN_JA: Record<string, string> = { planned: '予定', eaten: '完食', partial: '少し', skipped: '食べなかった' };
const STATUS_JA: Record<string, string> = { untried: '未食', watching: '様子見', tried: '既食', ng: '反応あり' };
const PREF_JA: Record<string, string> = { '': 'ふつう', normal: 'ふつう', like: '好き', dislike: '苦手' };

/** 変更の行の「前 → 後」の説明（分からなければ空） */
export function changeDetail(c: Change, o: Row | null | undefined, data: AllData): string {
  if (!o || c.op !== 'upsert') return '';
  const r = c.row;
  const out: string[] = [];
  const ch = (f: string) => (o[f] ?? '') !== (r[f] ?? '');
  const md = (d: string) => (d ? labelMD(d) : '空');
  switch (c.sheet) {
    case 'menus':
      if (ch('eaten')) out.push(`${EATEN_JA[o.eaten] ?? '予定'} → ${EATEN_JA[r.eaten] ?? '予定'}`);
      if (isStockKept(r) !== isStockKept(o)) out.push(isStockKept(r) ? '在庫は変えない' : isEaten(r) ? '在庫も減らす' : '在庫はそのまま');
      if (ch('stock_id') || ch('date') || ch('meal_no') || ch('slot')) out.push(`元：${menuText(o, data)}`);
      if (ch('qty')) out.push(`個数 ${o.qty || 1} → ${r.qty || 1}`);
      break;
    case 'stocks':
      if (ch('name')) out.push(`名前 ${o.name} → ${r.name}`);
      if (ch('quantity')) out.push(`在庫 ${Number(o.quantity) || 0} → ${Number(r.quantity) || 0}`);
      if (ch('active')) out.push(r.active === 'FALSE' ? '使い切りにした' : '使えるように戻した');
      break;
    case 'ingredients':
      if (ch('name')) out.push(`名前 ${o.name} → ${r.name}`);
      if (ch('preference')) out.push(`好き嫌い：${PREF_JA[o.preference ?? ''] ?? o.preference} → ${PREF_JA[r.preference ?? ''] ?? r.preference}`);
      if (ch('status')) out.push(`状態：${STATUS_JA[o.status] ?? o.status} → ${STATUS_JA[r.status] ?? r.status}`);
      if (ch('first_date')) out.push(`はじめて食べた日：${md(o.first_date)} → ${md(r.first_date)}`);
      break;
    case 'meal_counts':
      if (ch('meals_per_day')) out.push(`${o.meals_per_day}回食 → ${r.meals_per_day}回食`);
      break;
  }
  if (!out.length && !sameRow(o, r)) out.push('ほかの項目を変更');
  return out.join('・');
}
