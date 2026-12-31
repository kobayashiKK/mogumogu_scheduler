// 食べた記録（Phase 3）：在庫を減らし、新食材の初回日・状態を記録する
import { changeQty } from './batches';
import type { Ctx } from './checks';
import { dayMenus, menuIngredients, newFoodDates } from './checks';
import { addDays, today } from './dates';
import { isEaten, stockIngredients, usedQty, withStockKept } from './model';
import { parseStages, stageAdvanceCount, stagesEnabled } from './rules';
import type { Ingredient, Menu, Stock } from './types';

export type Eaten = Menu['eaten'];
export type Reaction = '' | 'none' | 'watch' | 'ng';

export interface RecordInput {
  menu: Menu;
  eaten: Eaten;
  reaction: Reaction;
  /** 在庫は変えずに記録する（もう手で実物に合わせてあるとき）。すでに在庫を減らしてある記録には効かない */
  keepStock?: boolean;
}

/** 記録したあとの献立で見たコンテキスト（食べなかった日を除いて「はじめて食べた日」を決めるため） */
export function recordedCtx(ctx: Ctx, inputs: RecordInput[]): Ctx {
  const eaten = new Map(inputs.map((x) => [x.menu.id, x.eaten]));
  return { ...ctx, data: { ...ctx.data, menus: ctx.data.menus.map((m) => ({ ...m, eaten: eaten.get(m.id) ?? m.eaten })) } };
}

/** 記録漏れを探す日数（昨日からさかのぼる）。読み込む範囲（今週の月曜の14日前から）に必ず収まる長さ */
export const UNRECORDED_DAYS = 14;

export interface UnrecordedMeal {
  date: string;
  meal: number;
  /** その回のうち、まだ記録していない献立 */
  menus: Menu[];
}

/** 昨日までの「食べた？」を記録していない回（古い順）。今日の分はまだ食べていないかもしれないので含めない */
export function unrecordedMeals(ctx: Ctx, now = today()): UnrecordedMeal[] {
  const out: UnrecordedMeal[] = [];
  for (let d = UNRECORDED_DAYS; d >= 1; d--) {
    const date = addDays(now, -d);
    for (const m of dayMenus(ctx, date)) {
      if ((m.eaten && m.eaten !== 'planned') || !ctx.stocks.has(m.stock_id)) continue;
      const meal = Number(m.meal_no);
      const last = out[out.length - 1];
      if (last && last.date === date && last.meal === meal) last.menus.push(m);
      else out.push({ date, meal, menus: [m] });
    }
  }
  return out;
}

export function applyRecords(ctx: Ctx, inputs: RecordInput[]): { menus: Menu[]; stocks: Stock[]; ingredients: Ingredient[] } {
  const nfd = newFoodDates(recordedCtx(ctx, inputs));
  const stockDelta = new Map<string, number>();
  const ingUpdates = new Map<string, Ingredient>();
  const menus: Menu[] = [];

  for (const { menu, eaten, reaction, keepStock } of inputs) {
    const now = isEaten({ eaten });
    const row = withStockKept({ ...menu, eaten, reaction: now ? reaction : '' }, now && !!keepStock && usedQty(menu) === 0);
    stockDelta.set(menu.stock_id, (stockDelta.get(menu.stock_id) ?? 0) + usedQty(menu) - usedQty(row));
    menus.push(row);

    if (!now) continue;
    for (const i of menuIngredients(ctx, menu)) {
      const isNewToday = nfd.get(i.id) === menu.date;
      if (!isNewToday) continue;
      const status = reaction === 'ng' ? 'ng' : reaction === 'watch' ? 'watching' : 'tried';
      const prev = ingUpdates.get(i.id);
      // 同じ記録の中で複数回ある場合は、より慎重な状態を残す（再記録なら上書き）
      const rank: Record<string, number> = { ng: 3, watching: 2, tried: 1 };
      const next = prev && rank[prev.status] > rank[status] ? prev.status : status;
      ingUpdates.set(i.id, { ...(prev ?? i), status: next, first_date: i.first_date || menu.date });
    }
  }

  const stocks: Stock[] = [];
  for (const [id, d] of stockDelta) {
    const s = ctx.stocks.get(id);
    if (!s || d === 0) continue;
    stocks.push(changeQty(s, d)); // 食べた分は古い作成日から減らす
  }
  return { menus, stocks, ingredients: [...ingUpdates.values()] };
}

export interface StageSuggestion {
  ing: Ingredient;
  current: string;
  next: string;
  done: number;
}

/** 今の段階を規定回数クリアした食材 */
export function stageSuggestions(ctx: Ctx): StageSuggestion[] {
  if (!stagesEnabled(ctx.data)) return [];
  const need = stageAdvanceCount(ctx.data);
  const out: StageSuggestion[] = [];
  for (const i of ctx.data.ingredients) {
    const stages = parseStages(i.stages);
    const cur = Number(i.stage_index) || 0;
    if (stages.length < 2 || cur >= stages.length - 1 || i.status === 'ng') continue;
    const done = ctx.data.menus.filter((m) => {
      if (!(m.eaten === 'eaten' || m.eaten === 'partial') || m.reaction === 'ng' || m.reaction === 'watch') return false;
      if (m.stage_index === '' || Number(m.stage_index) !== cur) return false;
      const s = ctx.stocks.get(m.stock_id);
      return !!s && stockIngredients(s, ctx.ings).some((x) => x.id === i.id);
    }).length;
    if (done >= need) out.push({ ing: i, current: stages[cur], next: stages[cur + 1], done });
  }
  return out;
}
