// 未保存の変更を、保存前に見せる明細にする
import { labelMD } from './dates';
import type { AllData, Change, SheetName } from './types';
import { SLOTS } from './types';
import { changeDetail, type Origin } from './undo';

export interface PendingLine {
  /** pending のキー（sheet:id） */
  key: string;
  sheet: SheetName;
  op: '追加' | '変更' | '削除';
  text: string;
  /** 変更の「前 → 後」（変更前が分かるときだけ） */
  detail: string;
}

export const SHEET_JA: Record<SheetName, string> = {
  menus: '献立', stocks: 'ストック', ingredients: '食材', meal_counts: '食事回数', settings: '設定',
};
const ORDER: SheetName[] = ['menus', 'stocks', 'ingredients', 'meal_counts', 'settings'];
const SETTING_JA: Record<string, string> = {
  periodic_rules: '定期食材のルール', new_food_rules: '新食材のルール', stale_days: '「古い」とみなす日数', stage_advance_count: '段階を上げる回数', weaning_phase: '離乳期', stages_enabled: '段階の機能',
};
const EATEN_JA: Record<string, string> = { eaten: '完食', partial: '少し', skipped: '食べなかった' };

export function describePending(pending: Record<string, Change>, data: AllData, origin: Origin = {}): PendingLine[] {
  const stockName = (id: string) => data.stocks.find((s) => s.id === id)?.name ?? '（不明なストック）';
  const lines = Object.entries(pending).map(([key, c]): PendingLine => {
    const r = c.row;
    const op = c.op === 'delete' ? '削除' : c.base_updated_at ? '変更' : '追加';
    let text: string;
    switch (c.sheet) {
      case 'menus': {
        const slot = SLOTS.find((s) => s.key === r.slot)?.label ?? r.slot;
        // 変更前が分かる変更は「予定 → 完食」を下に出すので、ここでは付けない
        const eaten = EATEN_JA[r.eaten] && !(op === '変更' && origin[key]) ? `（${EATEN_JA[r.eaten]}）` : '';
        text = `${labelMD(r.date)} ${r.meal_no}回目 ${slot}：${stockName(r.stock_id)}${eaten}`;
        break;
      }
      case 'stocks':
        text = `${r.name || '（名前なし）'}${r.active === 'FALSE' ? '（使い切り）' : `（在庫${Number(r.quantity) || 0}）`}`;
        break;
      case 'ingredients':
        text = r.name || '（名前なし）';
        break;
      case 'meal_counts':
        text = `${labelMD(r.start_date)}から ${r.meals_per_day}回食`;
        break;
      default:
        text = r.key.startsWith('ack:') ? `${labelMD(r.key.slice(4))} の1日チェックの承認` : SETTING_JA[r.key] ?? r.key;
    }
    return { key, sheet: c.sheet, op, text, detail: op === '変更' ? changeDetail(c, origin[key], data) : '' };
  });
  return lines.sort((a, b) => ORDER.indexOf(a.sheet) - ORDER.indexOf(b.sheet) || a.text.localeCompare(b.text, 'ja'));
}
