// スプレッドシートの各タブに対応する型。シート上はすべて文字列で保存される。

export type Nutrition = 'carb' | 'protein' | 'vitamin';
export type Slot = 'staple' | 'main' | 'side' | 'dessert';
export type SheetName = 'ingredients' | 'stocks' | 'menus' | 'meal_counts' | 'settings';

export interface Ingredient {
  id: string;
  name: string;
  nutrition: Nutrition | '';
  iron: string; // 'TRUE' | 'FALSE'
  allergen: string;
  risk: 'low' | 'mid' | 'high' | '';
  status: 'untried' | 'watching' | 'tried' | 'ng' | '';
  first_date: string;
  solo_ng: string;
  preference: '' | 'like' | 'normal' | 'dislike';
  stages: string; // JSON 配列
  stage_index: string;
  note: string;
  updated_at: string;
  updated_by: string;
}

export interface Stock {
  id: string;
  name: string;
  kind: 'single' | 'homemade' | 'commercial';
  ingredient_ids: string; // カンマ区切り
  slots: string; // カンマ区切り
  amount: string;
  unit: string;
  quantity: string;
  made_date: string;
  stage_index: string;
  active: string;
  note: string;
  updated_at: string;
  updated_by: string;
  /** 作成日ごとの在庫「YYYY-MM-DD:個数,…」（lib/batches.ts）。シートに列がなければ undefined */
  batches?: string;
}

export interface Menu {
  id: string;
  date: string;
  meal_no: string;
  slot: Slot;
  stock_id: string;
  qty: string;
  stage_index: string;
  source: 'manual' | 'auto';
  locked: string;
  eaten: 'planned' | 'eaten' | 'partial' | 'skipped';
  reaction: string;
  note: string;
  updated_at: string;
  updated_by: string;
}

export interface MealCount {
  id: string;
  start_date: string;
  meals_per_day: string;
  note: string;
  updated_at: string;
  updated_by: string;
}

export interface Setting {
  key: string;
  value: string;
  note: string;
  updated_at: string;
  updated_by: string;
}

export interface RowBySheet {
  ingredients: Ingredient;
  stocks: Stock;
  menus: Menu;
  meal_counts: MealCount;
  settings: Setting;
}

export type AnyRow = RowBySheet[SheetName];

export interface Change {
  sheet: SheetName;
  op: 'upsert' | 'delete';
  row: Record<string, string>;
  base_updated_at?: string;
}

export interface Conflict {
  sheet: SheetName;
  key: string;
  updated_at: string;
  updated_by: string;
}

export interface AllData {
  ingredients: Ingredient[];
  stocks: Stock[];
  menus: Menu[];
  meal_counts: MealCount[];
  settings: Setting[];
}

export const SLOTS: { key: Slot; label: string }[] = [
  { key: 'staple', label: '主食' },
  { key: 'main', label: '主菜' },
  { key: 'side', label: '副菜' },
  { key: 'dessert', label: 'デザート' },
];

export const NUTRITION_LABEL: Record<Nutrition, string> = {
  carb: '炭水化物',
  protein: 'たんぱく質',
  vitamin: 'ビタミン・ミネラル',
};

export const ALLERGEN_LABEL: Record<string, string> = {
  egg: '卵',
  wheat: '小麦',
  milk: '乳',
  soy: '大豆',
  fish: '魚',
  nuts: 'ナッツ',
  peanut: 'ピーナッツ',
};

export const KIND_LABEL: Record<Stock['kind'], string> = {
  single: '単品',
  homemade: '手作りミックス',
  commercial: '市販品',
};

export const STATUS_LABEL: Record<string, string> = {
  untried: '未食',
  watching: '様子見',
  tried: '既食',
  ng: 'NG',
};

export const PREFERENCE_LABEL: Record<string, string> = {
  '': '-',
  like: '好き',
  normal: '普通',
  dislike: '苦手',
};
