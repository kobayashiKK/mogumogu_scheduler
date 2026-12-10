// settings シートの JSON 設定を読み取る（無ければ既定値）
import type { AllData, Slot } from './types';

export interface PeriodicRule {
  allergen: string;
  label: string;
  per_week: number;
  min_gap: number;
  max_gap: number;
  slots: Slot[];
  /** 入れる回（複数可）。空なら指定なし */
  meals: number[];
  enabled: boolean;
  rotate?: boolean;
}

export type DayRule = 'any' | 'low_only' | 'none';
export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

export interface NewFoodRules {
  by_weekday: Record<(typeof WEEKDAY_KEYS)[number], DayRule>;
  max_per_day: number;
  meal_no: number;
}

export const DEFAULT_PERIODIC: PeriodicRule[] = [
  { allergen: 'egg', label: '卵', per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'], meals: [1], enabled: true },
  { allergen: 'wheat', label: '小麦', per_week: 3, min_gap: 2, max_gap: 3, slots: ['staple'], meals: [], enabled: true },
  { allergen: 'milk', label: '乳', per_week: 2, min_gap: 3, max_gap: 4, slots: ['main', 'dessert'], meals: [], enabled: true },
  { allergen: 'soy', label: '大豆', per_week: 2, min_gap: 3, max_gap: 4, slots: ['main'], meals: [], enabled: true },
  { allergen: 'nuts', label: 'ナッツ', per_week: 1, min_gap: 6, max_gap: 7, slots: ['dessert', 'side'], meals: [1], enabled: true, rotate: true },
];

export const DEFAULT_NEW_FOOD: NewFoodRules = {
  by_weekday: { mon: 'any', tue: 'any', wed: 'any', thu: 'low_only', fri: 'any', sat: 'low_only', sun: 'none' },
  max_per_day: 1,
  meal_no: 1,
};

function json<T>(data: AllData, key: string): T | null {
  const v = data.settings.find((s) => s.key === key)?.value;
  if (!v) return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

export function periodicRules(data: AllData): PeriodicRule[] {
  // 以前の形式（meal_no: 1つだけ）も読めるようにする
  const r = json<(PeriodicRule & { meal_no?: number | string | null })[]>(data, 'periodic_rules');
  if (!Array.isArray(r)) return DEFAULT_PERIODIC;
  return r.map(({ meal_no, ...x }) => ({
    ...x,
    per_week: Number(x.per_week) || 0,
    min_gap: Math.max(1, Number(x.min_gap) || 1),
    max_gap: Math.max(1, Number(x.max_gap) || 7),
    slots: (x.slots?.length ? x.slots : ['main']) as Slot[],
    meals: Array.isArray(x.meals)
      ? [...new Set(x.meals.map(Number).filter((n) => n > 0))].sort()
      : meal_no ? [Number(meal_no)] : [],
    enabled: x.enabled !== false,
  }));
}

export function newFoodRules(data: AllData): NewFoodRules {
  const r = json<Partial<NewFoodRules>>(data, 'new_food_rules');
  return {
    by_weekday: { ...DEFAULT_NEW_FOOD.by_weekday, ...(r?.by_weekday ?? {}) },
    max_per_day: Number(r?.max_per_day) || DEFAULT_NEW_FOOD.max_per_day,
    meal_no: Number(r?.meal_no) || DEFAULT_NEW_FOOD.meal_no,
  };
}

/** 段階（量のステップアップ）の機能を使うか。settings の stages_enabled が 'TRUE' のときだけ（既定は停止中） */
export function stagesEnabled(data: AllData): boolean {
  return String(data.settings.find((s) => s.key === 'stages_enabled')?.value).toUpperCase() === 'TRUE';
}

export function stageAdvanceCount(data: AllData): number {
  const v = Number(data.settings.find((s) => s.key === 'stage_advance_count')?.value);
  return v > 0 ? v : 3;
}

export function parseStages(stages: string): string[] {
  if (!stages) return [];
  try {
    const a = JSON.parse(stages);
    return Array.isArray(a) ? a.map(String) : [];
  } catch {
    return [];
  }
}
