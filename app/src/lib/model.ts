// データから画面表示用の情報を計算する（純粋関数）
import { diffDays, today } from './dates';
import type { AllData, Ingredient, Menu, Nutrition, Slot, Stock } from './types';
import { ALLERGEN_LABEL } from './types';

export const isTrue = (v: string | undefined) => String(v).toUpperCase() === 'TRUE';

export function ingredientMap(data: AllData): Map<string, Ingredient> {
  return new Map(data.ingredients.map((i) => [i.id, i]));
}

export function stockMap(data: AllData): Map<string, Stock> {
  return new Map(data.stocks.map((s) => [s.id, s]));
}

export function stockIngredients(stock: Stock, ings: Map<string, Ingredient>): Ingredient[] {
  return stock.ingredient_ids
    .split(',')
    .map((id) => ings.get(id.trim()))
    .filter((x): x is Ingredient => !!x);
}

const NUT_ORDER: Nutrition[] = ['carb', 'protein', 'vitamin'];

export function stockNutritions(stock: Stock, ings: Map<string, Ingredient>): Nutrition[] {
  const set = new Set(stockIngredients(stock, ings).map((i) => i.nutrition).filter(Boolean) as Nutrition[]);
  return NUT_ORDER.filter((n) => set.has(n));
}

const COLORS: Record<Nutrition, string> = { carb: '#fff1bf', protein: '#ffd9d6', vitamin: '#d8f0d4' };
const BORDERS: Record<Nutrition, string> = { carb: '#e8c34a', protein: '#e57368', vitamin: '#6cb563' };

/** 栄養区分の色（複数なら斜め塗り分け） */
export function nutritionStyle(nuts: Nutrition[]): { background: string; borderColor: string } {
  if (nuts.length === 0) return { background: '#f1f1f1', borderColor: '#ccc' };
  if (nuts.length === 1) return { background: COLORS[nuts[0]], borderColor: BORDERS[nuts[0]] };
  const step = 100 / nuts.length;
  const stops = nuts.map((n, i) => `${COLORS[n]} ${i * step}% ${(i + 1) * step}%`).join(', ');
  return { background: `linear-gradient(135deg, ${stops})`, borderColor: '#c49a6a' };
}

export interface StockTags {
  isNew: boolean;
  newNames: string[];
  iron: boolean;
  allergens: string[];
  dislike: string[];
  ng: string[];
}

export function stockTags(stock: Stock, ings: Map<string, Ingredient>): StockTags {
  const list = stockIngredients(stock, ings);
  const newOnes = list.filter((i) => i.status === 'untried' || i.status === '');
  return {
    isNew: newOnes.length > 0,
    newNames: newOnes.map((i) => i.name),
    iron: list.some((i) => isTrue(i.iron)),
    allergens: [...new Set(list.map((i) => ALLERGEN_LABEL[i.allergen]).filter(Boolean))],
    dislike: list.filter((i) => i.preference === 'dislike').map((i) => i.name),
    ng: list.filter((i) => i.status === 'ng').map((i) => i.name),
  };
}

/** その日の食事回数（meal_counts の履歴から） */
export function mealsPerDay(data: AllData, date: string): number {
  const rows = data.meal_counts
    .filter((m) => m.start_date && m.start_date <= date)
    .sort((a, b) => (a.start_date < b.start_date ? 1 : -1));
  const n = Number(rows[0]?.meals_per_day);
  return n >= 1 && n <= 3 ? n : 2;
}

export function menusOf(data: AllData, date: string, mealNo?: number, slot?: Slot): Menu[] {
  return data.menus.filter(
    (m) => m.date === date && (mealNo === undefined || Number(m.meal_no) === mealNo) && (slot === undefined || m.slot === slot),
  );
}

/** 1回の食事の栄養3区分 */
export function mealNutrition(menus: Menu[], stocks: Map<string, Stock>, ings: Map<string, Ingredient>): Set<Nutrition> {
  const set = new Set<Nutrition>();
  for (const m of menus) {
    const s = stocks.get(m.stock_id);
    if (s) stockNutritions(s, ings).forEach((n) => set.add(n));
  }
  return set;
}

/** 今日以降の献立（未記録）に入っている数 */
export function plannedCount(data: AllData, stockId: string): number {
  const t = today();
  return data.menus
    .filter((m) => m.stock_id === stockId && m.date >= t && (m.eaten === 'planned' || !m.eaten))
    .reduce((sum, m) => sum + (Number(m.qty) || 1), 0);
}

/** 今日から指定日の前日まで（inclusive なら当日も含む）の予定数。在庫がいつ尽きるかの判定に使う */
export function plannedUntil(data: AllData, stockId: string, date: string, inclusive = true): number {
  const t = today();
  return data.menus
    .filter((m) => m.stock_id === stockId && m.date >= t && (inclusive ? m.date <= date : m.date < date) && (m.eaten === 'planned' || !m.eaten))
    .reduce((sum, m) => sum + (Number(m.qty) || 1), 0);
}

/** 今の在庫では足りなくなる最初の日（予定を日付・回の順に在庫から割り当て、尽きた予定の日）。足りていれば undefined */
export function shortageDate(data: AllData, stockId: string): string | undefined {
  const t = today();
  let left = Number(data.stocks.find((s) => s.id === stockId)?.quantity) || 0;
  const menus = data.menus
    .filter((m) => m.stock_id === stockId && m.date >= t && (m.eaten === 'planned' || !m.eaten))
    .sort((a, b) => a.date.localeCompare(b.date) || Number(a.meal_no) - Number(b.meal_no));
  for (const m of menus) {
    left -= Number(m.qty) || 1;
    if (left < 0) return m.date;
  }
  return undefined;
}

export function staleDays(data: AllData): number {
  const v = Number(data.settings.find((s) => s.key === 'stale_days')?.value);
  return v > 0 ? v : 7;
}

export function madeInfo(stock: Stock, stale: number): { label: string; old: boolean } {
  if (!stock.made_date) return { label: '作成日なし', old: false };
  const days = diffDays(stock.made_date, today());
  const [, m, d] = stock.made_date.split('-').map(Number);
  const verb = stock.kind === 'commercial' ? '購入' : '作成';
  return { label: `${m}/${d}${verb}（${days <= 0 ? '今日' : `${days}日前`}）`, old: days >= stale };
}

export function amountLabel(stock: Stock, qty = 1): string {
  const a = Number(stock.amount);
  if (!a) return `${qty}個`;
  const unit = stock.unit || 'g';
  if (unit === '個') return `${a * qty}個`;
  if (['小さじ', '大さじ', '耳かき'].includes(unit)) return `${qty}個·${unit}${Math.round(a * qty * 10) / 10}`;
  return `${qty}個·${Math.round(a * qty * 10) / 10}${unit}`;
}

/** 仮ストック：献立に入れるために名前だけで作ったもの（構成食材が未登録） */
export function isDraft(s: Stock): boolean {
  return !s.ingredient_ids;
}

/** まだ作っていない「作る予定」のストック（仮ストック、または作成日がなく在庫 0 のもの）。「仮」と表示する */
export function isUnmade(s: Stock): boolean {
  return isDraft(s) || (!s.made_date && (Number(s.quantity) || 0) <= 0);
}

// ───────── 在庫を変えずに記録した献立 ─────────
/** 在庫を減らさずに「食べた」を記録した印（menus の note に入れる。列を増やさず、シートで見ても分かるように） */
const KEEP_MARK = '［在庫は変えずに記録］';
type EatenRow = { eaten?: string; qty?: string; note?: string };

export const isEaten = (m: EatenRow | null | undefined) => m?.eaten === 'eaten' || m?.eaten === 'partial';
export const isStockKept = (m: EatenRow | null | undefined) => isEaten(m) && !!m?.note?.includes(KEEP_MARK);

/** 印を付ける・外す（ほかのメモは残す） */
export function withStockKept<T extends EatenRow>(m: T, on: boolean): T {
  const note = m.note ?? '';
  if (note.includes(KEEP_MARK) === on) return m;
  return { ...m, note: on ? note + KEEP_MARK : note.replace(KEEP_MARK, '') };
}

/** この献立の記録で在庫から減らした数（未記録・食べなかった・在庫を変えずに記録したものは 0） */
export const usedQty = (m: EatenRow | null | undefined) => (isEaten(m) && !isStockKept(m) ? Number(m?.qty) || 1 : 0);
