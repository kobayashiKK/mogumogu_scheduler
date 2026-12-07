// きろく PDF（たべものずかん）に載せる内容を集める（純粋関数）
import { addDays, parseDate } from './dates';
import { ingredientMap, stockIngredients, stockMap, stockNutritions } from './model';
import type { AllData, Ingredient, Menu, Nutrition } from './types';
import { ALLERGEN_LABEL } from './types';

export interface ReportFood {
  id: string;
  name: string;
  nutrition: Nutrition | '';
  /** はじめて食べた日（分からなければ空） */
  first: string;
  like: boolean;
  dislike: boolean;
  ng: boolean;
  allergen: string;
}

export interface ReportMonth {
  key: string; // YYYY-MM
  label: string; // 2026年6月
  foods: ReportFood[];
  events: string[];
}

export interface CalDay {
  date: string;
  /** その日に食べたストックの栄養区分（1品ごと） */
  dots: Nutrition[];
  news: string[];
  meals: { no: number; items: string[] }[];
}

export interface CalMonth {
  key: string;
  label: string;
  /** 月曜始まりで 1 日の前に入る空きマスの数 */
  lead: number;
  days: CalDay[];
  newCount: number;
  mealsPerDay: number;
}

export interface Report {
  from: string;
  to: string;
  foods: ReportFood[];
  byNut: Record<Nutrition | 'other', ReportFood[]>;
  meals: number;
  likes: number;
  allergens: string[];
  months: ReportMonth[];
  undated: ReportFood[];
  calendar: CalMonth[];
}

const ate = (m: Menu) => m.eaten === 'eaten' || m.eaten === 'partial';
const monthKey = (d: string) => d.slice(0, 7);
const monthLabel = (k: string) => `${Number(k.slice(0, 4))}年${Number(k.slice(5, 7))}月`;

/** 期間内の月（YYYY-MM）を古い順に */
function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let k = monthKey(from);
  while (k <= monthKey(to)) {
    out.push(k);
    const [y, m] = k.split('-').map(Number);
    k = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  }
  return out;
}

/**
 * data のマスタと、期間の献立 menus（全件読み込んだもの）からきろくを作る。
 * 食べた食材＝状態が「食べた・様子見・反応あり」のもの。はじめて食べた日は first_date、なければ献立の記録から。
 */
export function buildReport(data: AllData, menus: Menu[], from: string, to: string): Report {
  const ings = ingredientMap(data);
  const stocks = stockMap(data);
  const inRange = menus.filter((m) => m.date >= from && m.date <= to && ate(m)).sort((a, b) => a.date.localeCompare(b.date));

  // 献立の記録からの「はじめて食べた日」
  const firstAte = new Map<string, string>();
  for (const m of menus) {
    if (!ate(m)) continue;
    const s = stocks.get(m.stock_id);
    if (!s) continue;
    for (const i of stockIngredients(s, ings)) {
      const cur = firstAte.get(i.id);
      if (!cur || m.date < cur) firstAte.set(i.id, m.date);
    }
  }

  const toFood = (i: Ingredient): ReportFood => ({
    id: i.id, name: i.name, nutrition: i.nutrition, first: i.first_date || firstAte.get(i.id) || '',
    like: i.preference === 'like', dislike: i.preference === 'dislike', ng: i.status === 'ng',
    allergen: ALLERGEN_LABEL[i.allergen] ?? '',
  });
  const eatenStatus = new Set(['tried', 'watching', 'ng']);
  const foods = data.ingredients
    .filter((i) => eatenStatus.has(i.status) || firstAte.has(i.id))
    .map(toFood)
    // 期間の終わりまでに食べたもの（日付が分からないものも含める）
    .filter((f) => !f.first || f.first <= to)
    .sort((a, b) => (a.first || '9999').localeCompare(b.first || '9999') || a.name.localeCompare(b.name, 'ja'));

  const byNut: Report['byNut'] = { carb: [], protein: [], vitamin: [], other: [] };
  for (const f of foods) byNut[f.nutrition || 'other'].push(f);

  // 年表：期間内にはじめて食べた食材を月ごとに
  const keys = monthsBetween(from, to);
  const months: ReportMonth[] = keys.map((k) => ({ key: k, label: monthLabel(k), foods: [], events: [] }));
  const byKey = new Map(months.map((m) => [m.key, m]));
  for (const f of foods) if (f.first && f.first >= from) byKey.get(monthKey(f.first))?.foods.push(f);
  // 出来事：アレルゲンをはじめて食べた日、食事回数の切り替え
  const seenAllergen = new Set<string>();
  for (const f of foods) {
    if (!f.allergen || !f.first || seenAllergen.has(f.allergen)) continue;
    seenAllergen.add(f.allergen);
    if (f.first >= from) byKey.get(monthKey(f.first))?.events.push(`${md(f.first)} はじめての${f.allergen}（${f.name}）`);
  }
  for (const mc of [...data.meal_counts].sort((a, b) => a.start_date.localeCompare(b.start_date))) {
    if (mc.start_date >= from && mc.start_date <= to) {
      byKey.get(monthKey(mc.start_date))?.events.push(`${md(mc.start_date)} ${mc.meals_per_day}回食スタート`);
    }
  }
  const firstMonth = months.findIndex((m) => m.foods.length || m.events.length);
  const trimmed = firstMonth < 0 ? [] : months.slice(firstMonth);

  // 食べた回数（日付と回の組）
  const meals = new Set(inRange.map((m) => `${m.date}#${m.meal_no}`)).size;

  // カレンダー：食べた記録のある月だけ
  const newOn = new Map<string, string[]>();
  for (const f of foods) if (f.first) newOn.set(f.first, [...(newOn.get(f.first) ?? []), f.name]);
  const calKeys = [...new Set(inRange.map((m) => monthKey(m.date)))];
  const calendar: CalMonth[] = calKeys.map((k) => {
    const first = `${k}-01`;
    const lead = (parseDate(first).getDay() + 6) % 7;
    const days: CalDay[] = [];
    for (let d = first; monthKey(d) === k; d = addDays(d, 1)) {
      const dm = inRange.filter((m) => m.date === d);
      const dots: Nutrition[] = [];
      const meals = new Map<number, string[]>();
      for (const m of dm) {
        const s = stocks.get(m.stock_id);
        if (!s) continue;
        dots.push(...stockNutritions(s, ings));
        const no = Number(m.meal_no) || 1;
        meals.set(no, [...(meals.get(no) ?? []), s.name]);
      }
      days.push({
        date: d, dots, news: dm.length ? newOn.get(d) ?? [] : [],
        meals: [...meals.entries()].sort((a, b) => a[0] - b[0]).map(([no, items]) => ({ no, items })),
      });
    }
    const maxMeals = Math.max(0, ...days.map((d) => d.meals.length));
    return { key: k, label: monthLabel(k), lead, days, newCount: days.reduce((n, d) => n + d.news.length, 0), mealsPerDay: maxMeals };
  });

  return {
    from, to, foods, byNut, meals,
    likes: foods.filter((f) => f.like).length,
    allergens: [...new Set(foods.filter((f) => !f.ng && f.allergen).map((f) => f.allergen))],
    months: trimmed,
    undated: foods.filter((f) => !f.first),
    calendar,
  };
}

function md(d: string): string {
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
}

/** 期間「全部」の開始日：いちばん古い記録の日 */
export function earliestDate(data: AllData, fallback: string): string {
  const ds = [
    ...data.ingredients.map((i) => i.first_date),
    ...data.meal_counts.map((m) => m.start_date),
  ].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
  return ds.length ? ds.sort()[0] : fallback;
}
