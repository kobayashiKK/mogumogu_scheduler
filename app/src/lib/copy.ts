// 献立を文字にする（LINE などに貼って確認する用）
import { makeCtx, newIngredientsOn } from './checks';
import { labelMD } from './dates';
import { amountLabel, menusOf, stockIngredients } from './model';
import type { AllData } from './types';
import { SLOTS } from './types';

const EATEN_JA: Record<string, string> = { eaten: '完食', partial: '少し', skipped: '食べなかった' };

/**
 * 1 回分の献立の文字。例：
 * 12/12（土） 1回目
 * 主食：10倍がゆ 1個·30g
 * 主菜：しらす 1個（はじめて）
 */
export function mealText(data: AllData, date: string, meal: number): string {
  const ctx = makeCtx(data);
  const news = newIngredientsOn(ctx, date);
  const ms = menusOf(data, date, meal);
  const lines = [`${labelMD(date)} ${meal}回目`];
  for (const s of SLOTS) {
    for (const m of ms.filter((x) => x.slot === s.key)) {
      const st = ctx.stocks.get(m.stock_id);
      if (!st) continue;
      const notes: string[] = [];
      if (stockIngredients(st, ctx.ings).some((i) => news.has(i.id))) notes.push('はじめて');
      if (EATEN_JA[m.eaten]) notes.push(EATEN_JA[m.eaten]);
      const amount = amountLabel(st, Number(m.qty) || 1).replace('·', ' ');
      lines.push(`${s.label}：${st.name} ${amount}${notes.length ? `（${notes.join('・')}）` : ''}`);
    }
  }
  return lines.join('\n');
}
