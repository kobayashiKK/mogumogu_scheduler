// デモモード：Apps Script の代わりに端末内（localStorage）で同じ動きをする疑似サーバー
import type { Api, SaveResult } from './api';
import type { AllData, Change, Conflict, SheetName } from './types';
import { addDays, today, weekStart } from './dates';
import { newId } from './ids';

const KEY = 'mogumogu.demo.db';

type Db = Record<SheetName, Record<string, string>[]>;

const keyCol = (sheet: SheetName) => (sheet === 'settings' ? 'key' : 'id');

function nowIso(): string {
  return new Date().toISOString();
}

function ing(id: string, name: string, nutrition: string, o: Partial<Record<string, string>> = {}) {
  return {
    id, name, nutrition, iron: 'FALSE', allergen: '', risk: nutrition === 'vitamin' ? 'low' : 'mid',
    status: 'tried', first_date: '', solo_ng: 'FALSE', preference: 'normal', stages: '', stage_index: '',
    note: '', updated_at: 'seed', updated_by: 'demo', ...o,
  };
}

function seed(): Db {
  const t = today();
  const ws = weekStart(t);
  const ingredients = [
    ing('i_rice', '白米', 'carb', { preference: 'like' }),
    ing('i_udon', 'うどん', 'carb', { allergen: 'wheat', risk: 'high' }),
    ing('i_pota', 'じゃがいも', 'carb', { risk: 'low' }),
    ing('i_swpo', 'さつまいも', 'carb', { risk: 'low', preference: 'like' }),
    ing('i_corn', 'とうもろこし', 'carb', { risk: 'low' }),
    ing('i_yolk', '卵黄', 'protein', { allergen: 'egg', risk: 'high', iron: 'TRUE' }),
    ing('i_egg', '全卵', 'protein', { allergen: 'egg', risk: 'high', iron: 'TRUE', status: 'untried' }),
    ing('i_tofu', '豆腐', 'protein', { allergen: 'soy' }),
    ing('i_kina', 'きなこ', 'protein', { allergen: 'soy', iron: 'TRUE' }),
    ing('i_shir', 'しらす', 'protein', { allergen: 'fish', preference: 'dislike' }),
    ing('i_tai', '鯛', 'protein', { allergen: 'fish' }),
    ing('i_tara', 'たら', 'protein', { allergen: 'fish' }),
    ing('i_sasa', '鶏ささみ', 'protein', { status: 'untried' }),
    ing('i_yogu', 'ヨーグルト', 'protein', { allergen: 'milk', risk: 'high' }),
    ing('i_walnut', 'くるみ', 'protein', { allergen: 'nuts', risk: 'high', status: 'untried' }),
    ing('i_carr', '人参', 'vitamin'),
    ing('i_onio', '玉ねぎ', 'vitamin', { solo_ng: 'TRUE' }),
    ing('i_pump', 'かぼちゃ', 'vitamin', { preference: 'dislike' }),
    ing('i_spin', 'ほうれん草', 'vitamin', { iron: 'TRUE' }),
    ing('i_koma', '小松菜', 'vitamin', { iron: 'TRUE' }),
    ing('i_cabb', 'キャベツ', 'vitamin'),
    ing('i_toma', 'トマト', 'vitamin'),
    ing('i_broc', 'ブロッコリー', 'vitamin'),
    ing('i_peas', 'グリンピース', 'vitamin'),
    ing('i_haku', '白菜', 'vitamin', { status: 'untried' }),
    ing('i_bana', 'バナナ', 'vitamin', { preference: 'like' }),
    ing('i_appl', 'りんご', 'vitamin'),
    ing('i_stra', 'いちご', 'vitamin', { status: 'untried' }),
  ];
  // 食べたことのある食材に「はじめて食べた日」を入れておく（きろく PDF のサンプル用）
  ingredients.filter((i) => i.status === 'tried').forEach((i, n) => { i.first_date = addDays(t, -150 + n * 6); });
  const st = (id: string, name: string, kind: string, ids: string, slots: string, amount: string, qty: string, made: number, unit = 'g') => ({
    id, name, kind, ingredient_ids: ids, slots, amount, unit, quantity: qty, made_date: addDays(t, -made),
    stage_index: '', active: 'TRUE', note: '', updated_at: 'seed', updated_by: 'demo', batches: '',
  });
  const stocks = [
    st('s_kayu', '5倍がゆ', 'single', 'i_rice', 'staple', '30', '12', 2),
    st('s_udon', 'うどん', 'single', 'i_udon', 'staple', '20', '5', 4),
    st('s_yolk', '固ゆで卵黄', 'single', 'i_yolk', 'main', '1', '3', 3, '個'),
    st('s_tofu', '豆腐', 'single', 'i_tofu', 'main', '15', '4', 5),
    st('s_shir', 'しらす', 'single', 'i_shir', 'main', '10', '3', 5),
    st('s_tai', '鯛', 'single', 'i_tai', 'main', '10', '2', 9),
    st('s_tara', 'たら', 'single', 'i_tara', 'main', '10', '4', 2),
    st('s_mix', '人参玉ねぎじゃが', 'homemade', 'i_carr,i_onio,i_pota', 'side', '15', '5', 8),
    st('s_spin', '人参ほうれん草', 'homemade', 'i_carr,i_spin', 'side', '15', '4', 3),
    st('s_broc', 'ブロッコリー', 'single', 'i_broc', 'side', '10', '4', 1),
    st('s_onio', '玉ねぎ', 'single', 'i_onio', 'side', '10', '3', 6),
    st('s_pump', 'かぼちゃ', 'single', 'i_pump', 'side', '15', '2', 4),
    st('s_haku', '白菜', 'single', 'i_haku', 'side', '10', '3', 1),
    st('s_bana', 'バナナ', 'single', 'i_bana', 'dessert', '10', '6', 0),
    st('s_kbana', 'きな粉バナナ', 'homemade', 'i_kina,i_bana', 'dessert', '15', '3', 2),
    st('s_bf', '野菜リゾット（BF）', 'commercial', 'i_rice,i_carr,i_pump', 'staple', '80', '2', 10),
  ];
  const mn = (date: string, meal: string, slot: string, stock: string, qty = '1') => ({
    id: newId('mnu'), date, meal_no: meal, slot, stock_id: stock, qty, stage_index: '', source: 'manual',
    locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: 'seed', updated_by: 'demo',
  });
  const menus = [
    mn(ws, '1', 'staple', 's_kayu', '2'), mn(ws, '1', 'main', 's_yolk'), mn(ws, '1', 'side', 's_mix'), mn(ws, '1', 'dessert', 's_bana'),
    mn(ws, '2', 'staple', 's_kayu', '2'), mn(ws, '2', 'main', 's_tai'), mn(ws, '2', 'side', 's_spin'),
    mn(addDays(ws, 1), '1', 'staple', 's_udon'), mn(addDays(ws, 1), '1', 'main', 's_shir'), mn(addDays(ws, 1), '1', 'side', 's_onio'),
    mn(addDays(ws, 1), '2', 'staple', 's_kayu', '2'), mn(addDays(ws, 1), '2', 'side', 's_mix'), mn(addDays(ws, 1), '2', 'dessert', 's_kbana'),
  ];
  // 過去 4 週間の食べた記録（きろく PDF のサンプル用）
  const mains = ['s_tofu', 's_tai', 's_shir', 's_yolk', 's_tara'];
  const sides = ['s_mix', 's_spin', 's_broc', 's_onio', 's_pump'];
  for (let d = 28; d >= 1; d--) {
    const date = addDays(t, -d);
    if (date >= ws) continue;
    const meals = d > 7 ? 1 : 2;
    for (let m = 1; m <= meals; m++) {
      const k = d * 2 + m;
      for (const [slot, stock] of [['staple', 's_kayu'], ['main', mains[k % 5]], ['side', sides[(k * 3) % 5]]] as const) {
        menus.push({ ...mn(date, String(m), slot, stock), eaten: k % 7 === 0 ? 'partial' : 'eaten' });
      }
      if (k % 3 === 0) menus.push({ ...mn(date, String(m), 'dessert', 's_bana'), eaten: 'eaten' });
    }
  }
  const settings = [
    { key: 'stale_days', value: '7', note: '', updated_at: 'seed', updated_by: 'demo' },
  ];
  const meal_counts = [
    { id: 'mc_1', start_date: addDays(t, -40), meals_per_day: '1', note: '', updated_at: 'seed', updated_by: 'demo' },
    { id: 'mc_2', start_date: addDays(t, -7), meals_per_day: '2', note: '', updated_at: 'seed', updated_by: 'demo' },
  ];
  return { ingredients, stocks, menus, settings, meal_counts };
}

function load(): Db {
  const raw = localStorage.getItem(KEY);
  if (raw) return JSON.parse(raw);
  const db = seed();
  localStorage.setItem(KEY, JSON.stringify(db));
  return db;
}

function store(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}

export function resetDemo() {
  localStorage.removeItem(KEY);
}

const wait = () => new Promise((r) => setTimeout(r, 150));

export function createDemoBackend(): Api {
  return {
    async ping() {
      await wait();
    },
    async getAll(from, to) {
      await wait();
      const db = load();
      return {
        ...db,
        menus: db.menus.filter((m) => m.date >= from && m.date <= to),
      } as unknown as AllData;
    },
    async getMenus(from, to) {
      await wait();
      return load().menus.filter((m) => m.date >= from && m.date <= to) as never;
    },
    async save(changes: Change[], user: string): Promise<SaveResult> {
      await wait();
      const db = load();
      const conflicts: Conflict[] = [];
      for (const c of changes) {
        const k = keyCol(c.sheet);
        const cur = db[c.sheet].find((r) => r[k] === c.row[k]);
        if (cur && c.base_updated_at && cur.updated_at !== c.base_updated_at) {
          conflicts.push({ sheet: c.sheet, key: c.row[k], updated_at: cur.updated_at, updated_by: cur.updated_by });
        }
      }
      if (conflicts.length) return { ok: false, error: 'conflict', conflicts };
      const now = nowIso();
      const saved = [];
      for (const c of changes) {
        const k = keyCol(c.sheet);
        const list = db[c.sheet];
        const idx = list.findIndex((r) => r[k] === c.row[k]);
        if (c.op === 'delete') {
          if (idx >= 0) list.splice(idx, 1);
          continue;
        }
        const row = { ...c.row, updated_at: now, updated_by: user };
        if (idx >= 0) list[idx] = row;
        else list.push(row);
        saved.push({ sheet: c.sheet, row });
      }
      store(db);
      return { ok: true, saved, now };
    },
  };
}
