/**
 * もぐもぐスケジューラー Apps Script
 *
 * 使い方（詳細は docs/setup-gas.md）
 *   1. スプレッドシートの「拡張機能 > Apps Script」にこのファイルを貼り付ける
 *   2. 関数 setup を選んで実行 → タブ・見出し・初期データ・合言葉が作られる
 *   3. 「デプロイ > 新しいデプロイ > ウェブアプリ」（実行ユーザー: 自分 / アクセス: 全員）
 *
 * API（すべて POST・Content-Type: text/plain・本文は JSON）
 *   { token, action: "ping" }
 *   { token, action: "getAll", from: "2026-12-01", to: "2026-12-31" }
 *   { token, action: "getMenus", from, to }
 *   { token, action: "save", user: "パパ", changes: [ { sheet, op: "upsert"|"delete", row, base_updated_at } ] }
 */

// ───────────────────────── シート定義 ─────────────────────────
const SHEETS = {
  ingredients: {
    title: 'ingredients',
    headers: ['id', 'name', 'nutrition', 'iron', 'allergen', 'risk', 'status', 'first_date',
              'solo_ng', 'stages', 'stage_index', 'note', 'updated_at', 'updated_by'],
    enums: {
      nutrition: ['carb', 'protein', 'vitamin'],
      iron: ['TRUE', 'FALSE'],
      risk: ['low', 'mid', 'high'],
      status: ['untried', 'watching', 'tried', 'ng'],
      solo_ng: ['TRUE', 'FALSE'],
    },
  },
  stocks: {
    title: 'stocks',
    headers: ['id', 'name', 'kind', 'ingredient_ids', 'slots', 'amount', 'unit', 'quantity',
              'made_date', 'stage_index', 'active', 'note', 'updated_at', 'updated_by'],
    enums: {
      kind: ['single', 'homemade', 'commercial'],
      unit: ['g', 'ml', '個', '小さじ', '耳かき'],
      active: ['TRUE', 'FALSE'],
    },
  },
  menus: {
    title: 'menus',
    headers: ['id', 'date', 'meal_no', 'slot', 'stock_id', 'qty', 'stage_index', 'source',
              'locked', 'eaten', 'reaction', 'note', 'updated_at', 'updated_by'],
    enums: {
      meal_no: ['1', '2', '3'],
      slot: ['staple', 'main', 'side', 'dessert'],
      source: ['manual', 'auto'],
      locked: ['TRUE', 'FALSE'],
      eaten: ['planned', 'eaten', 'partial', 'skipped'],
      reaction: ['', 'none', 'watch', 'ng'],
    },
  },
  meal_counts: {
    title: 'meal_counts',
    headers: ['id', 'start_date', 'meals_per_day', 'note', 'updated_at', 'updated_by'],
    enums: { meals_per_day: ['1', '2', '3'] },
  },
  settings: {
    title: 'settings',
    headers: ['key', 'value', 'note', 'updated_at', 'updated_by'],
    enums: {},
  },
};

const ID_PREFIX = { ingredients: 'ing', stocks: 'stk', menus: 'mnu', meal_counts: 'mc' };
const KEY_COLUMN = { settings: 'key' }; // それ以外は id

// ───────────────────────── 初期データ ─────────────────────────
// 段階（量のステップアップ）の提案値。設定画面・シートから変更可能。
const STAGES = {
  egg: ['固ゆで卵黄 耳かき1杯', '卵黄 小さじ1/4', '卵黄 小さじ1/2', '卵黄 1個分',
        '全卵 小さじ1（白身を少量追加）', '全卵 1/3個', '全卵 1/2個', '全卵 2/3個'],
  wheat: ['うどん 小さじ1（約5g）', 'うどん 10g', 'うどん 20g', 'うどん 35g', 'うどん 55g', 'うどん 1食分（後期 60〜90g）'],
  milk: ['ヨーグルト 小さじ1', 'ヨーグルト 小さじ2', 'ヨーグルト 大さじ1', 'ヨーグルト 30g', 'ヨーグルト 50g', 'ヨーグルト 80g'],
  soy: ['豆腐 小さじ1', '豆腐 10g', '豆腐 25g', '豆腐 45g'],
  nuts: ['ナッツパウダー/ペースト 耳かき1杯', '小さじ1/8', '小さじ1/4', '小さじ1/2', '小さじ1'],
};

// [name, nutrition, iron, allergen, risk, solo_ng, stagesKey]
const INITIAL_INGREDIENTS = [
  // 炭水化物
  ['米', 'carb', false, '', 'mid', false, ''],
  ['小麦（うどん・パン・そうめん）', 'carb', false, 'wheat', 'high', false, 'wheat'],
  ['オートミール', 'carb', false, '', 'mid', false, ''],
  ['じゃがいも', 'carb', false, '', 'low', false, ''],
  ['さつまいも', 'carb', false, '', 'low', false, ''],
  ['里芋', 'carb', false, '', 'low', false, ''],
  ['とうもろこし（コーン）', 'carb', false, '', 'low', false, ''],
  // たんぱく質
  ['卵', 'protein', true, 'egg', 'high', false, 'egg'],
  ['豆腐', 'protein', false, 'soy', 'mid', false, 'soy'],
  ['高野豆腐', 'protein', true, 'soy', 'mid', false, ''],
  ['納豆', 'protein', true, 'soy', 'mid', false, ''],
  ['きな粉', 'protein', true, 'soy', 'mid', false, ''],
  ['しらす', 'protein', false, 'fish', 'mid', false, ''],
  ['鯛', 'protein', false, 'fish', 'mid', false, ''],
  ['かれい', 'protein', false, 'fish', 'mid', false, ''],
  ['鮭', 'protein', false, 'fish', 'mid', false, ''],
  ['まぐろ', 'protein', true, 'fish', 'mid', false, ''],
  ['かつお', 'protein', true, 'fish', 'mid', false, ''],
  ['鶏ささみ', 'protein', false, '', 'mid', false, ''],
  ['鶏むね肉', 'protein', false, '', 'mid', false, ''],
  ['鶏レバー', 'protein', true, '', 'mid', false, ''],
  ['牛赤身', 'protein', true, '', 'mid', false, ''],
  ['豚赤身', 'protein', false, '', 'mid', false, ''],
  ['プレーンヨーグルト', 'protein', false, 'milk', 'high', false, 'milk'],
  ['チーズ', 'protein', false, 'milk', 'high', false, ''],
  ['くるみ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['カシューナッツ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['ピーナッツ', 'protein', false, 'peanut', 'high', false, 'nuts'],
  // ビタミン・ミネラル（野菜）
  ['にんじん', 'vitamin', false, '', 'low', false, ''],
  ['かぼちゃ', 'vitamin', false, '', 'low', false, ''],
  ['玉ねぎ', 'vitamin', false, '', 'low', true, ''],
  ['キャベツ', 'vitamin', false, '', 'low', false, ''],
  ['白菜', 'vitamin', false, '', 'low', false, ''],
  ['大根', 'vitamin', false, '', 'low', false, ''],
  ['かぶ', 'vitamin', false, '', 'low', false, ''],
  ['ほうれん草', 'vitamin', true, '', 'low', false, ''],
  ['小松菜', 'vitamin', true, '', 'low', false, ''],
  ['ブロッコリー', 'vitamin', false, '', 'low', false, ''],
  ['トマト', 'vitamin', false, '', 'low', false, ''],
  ['なす', 'vitamin', false, '', 'low', false, ''],
  ['きゅうり', 'vitamin', false, '', 'low', false, ''],
  ['グリーンピース', 'vitamin', false, '', 'low', false, ''],
  // ビタミン・ミネラル（果物）※果物は新食材リスク mid（木・土に入れない）としている
  ['りんご', 'vitamin', false, '', 'mid', false, ''],
  ['バナナ', 'vitamin', false, '', 'mid', false, ''],
  ['いちご', 'vitamin', false, '', 'mid', false, ''],
  ['みかん', 'vitamin', false, '', 'mid', false, ''],
];

const INITIAL_SETTINGS = [
  ['periodic_rules', JSON.stringify([
    { allergen: 'egg',   label: '卵',    per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'],            meal_no: 1,    enabled: true },
    { allergen: 'wheat', label: '小麦',  per_week: 3, min_gap: 2, max_gap: 3, slots: ['staple'],          meal_no: null, enabled: true },
    { allergen: 'milk',  label: '乳',    per_week: 2, min_gap: 3, max_gap: 4, slots: ['main', 'dessert'], meal_no: null, enabled: true },
    { allergen: 'soy',   label: '大豆',  per_week: 2, min_gap: 3, max_gap: 4, slots: ['main'],            meal_no: null, enabled: true },
    { allergen: 'nuts',  label: 'ナッツ', per_week: 1, min_gap: 6, max_gap: 7, slots: ['dessert', 'side'], meal_no: 1,    enabled: true },
  ]), '定期食材（自動配置）のルール'],
  ['new_food_rules', JSON.stringify({
    by_weekday: { mon: 'any', tue: 'any', wed: 'any', thu: 'low_only', fri: 'any', sat: 'low_only', sun: 'none' },
    max_per_day: 1,
    meal_no: 1,
  }), '新食材ルール（any=可 / low_only=リスク低のみ / none=不可）'],
  ['stage_advance_count', '3', '同じ段階を何回クリアしたら次段階を提案するか'],
  ['weaning_phase', 'late', '離乳期 early(5-6か月) / middle(7-8) / late(9-11) / complete(12-18)'],
  ['weaning_targets', JSON.stringify({
    middle:   { grain: '全がゆ 50〜80g', veg_fruit: '20〜30g', protein: '魚10〜15g / 肉10〜15g / 豆腐30〜40g / 卵黄1〜全卵1/3 / 乳製品50〜70g' },
    late:     { grain: '全がゆ90g〜軟飯80g', veg_fruit: '30〜40g', protein: '魚15g / 肉15g / 豆腐45g / 全卵1/2 / 乳製品80g' },
    complete: { grain: '軟飯90g〜ご飯80g', veg_fruit: '40〜50g', protein: '魚15〜20g / 肉15〜20g / 豆腐50〜55g / 全卵1/2〜2/3 / 乳製品100g' },
  }), '1回あたりの目安量（厚労省「授乳・離乳の支援ガイド」より）'],
  ['stages', JSON.stringify(STAGES), '段階のテンプレート'],
];

// ───────────────────────── セットアップ ─────────────────────────
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEETS).forEach(function (key) {
    const def = SHEETS[key];
    let sh = ss.getSheetByName(def.title);
    if (!sh) sh = ss.insertSheet(def.title);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold').setBackground('#ffe3cf');
      sh.setFrozenRows(1);
    }
    // 日付・数値の自動変換を防ぐため全列を書式なしテキストにする
    sh.getRange(1, 1, sh.getMaxRows(), def.headers.length).setNumberFormat('@');
    // 直接編集用のドロップダウン
    Object.keys(def.enums).forEach(function (col) {
      const c = def.headers.indexOf(col) + 1;
      const rule = SpreadsheetApp.newDataValidation().requireValueInList(def.enums[col], true).setAllowInvalid(true).build();
      sh.getRange(2, c, sh.getMaxRows() - 1, 1).setDataValidation(rule);
    });
  });

  // 既定の「シート1」が空なら削除
  ['シート1', 'Sheet1'].forEach(function (n) {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });

  const now = nowIso_();
  const ingSheet = ss.getSheetByName('ingredients');
  if (ingSheet.getLastRow() <= 1) {
    const seen = {};
    const rows = INITIAL_INGREDIENTS.filter(function (r) {
      if (seen[r[0]]) return false; seen[r[0]] = true; return true;
    }).map(function (r) {
      return [newId_('ingredients'), r[0], r[1], String(r[2]).toUpperCase(), r[3], r[4], 'untried', '',
              String(r[5]).toUpperCase(), r[6] ? JSON.stringify(STAGES[r[6]]) : '', r[6] ? '0' : '', '', now, 'setup'];
    });
    ingSheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }

  const setSheet = ss.getSheetByName('settings');
  if (setSheet.getLastRow() <= 1) {
    const rows = INITIAL_SETTINGS.map(function (r) { return [r[0], r[1], r[2], now, 'setup']; });
    setSheet.getRange(2, 1, rows.length, 5).setValues(rows);
  }

  const mcSheet = ss.getSheetByName('meal_counts');
  if (mcSheet.getLastRow() <= 1) {
    mcSheet.getRange(2, 1, 1, 6).setValues([[newId_('meal_counts'), todayStr_(), '2', '初期値（設定画面で変更）', now, 'setup']]);
  }

  // 合言葉（API トークン）
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('APP_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    props.setProperty('APP_TOKEN', token);
  }
  Logger.log('セットアップ完了。合言葉: ' + token + '（アプリの初回接続画面で入力してください）');
}

/** 合言葉を作り直したいときに実行 */
function resetToken() {
  const token = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  PropertiesService.getScriptProperties().setProperty('APP_TOKEN', token);
  Logger.log('新しい合言葉: ' + token);
}

// ───────────────────────── Web API ─────────────────────────
function doGet() {
  return json_({ ok: true, app: 'mogumogu_scheduler', message: 'POST でアクセスしてください' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    const token = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
    if (!token || req.token !== token) return json_({ ok: false, error: 'unauthorized' });

    switch (req.action) {
      case 'ping':
        return json_({ ok: true, now: nowIso_() });
      case 'getAll':
        return json_({
          ok: true,
          ingredients: readSheet_('ingredients'),
          stocks: readSheet_('stocks'),
          meal_counts: readSheet_('meal_counts'),
          settings: readSheet_('settings'),
          menus: readMenus_(req.from, req.to),
          now: nowIso_(),
        });
      case 'getMenus':
        return json_({ ok: true, menus: readMenus_(req.from, req.to), now: nowIso_() });
      case 'save':
        return json_(save_(req.changes || [], req.user || 'unknown'));
      default:
        return json_({ ok: false, error: 'unknown action: ' + req.action });
    }
  } catch (err) {
    return json_({ ok: false, error: String(err && err.stack || err) });
  }
}

/**
 * 変更をまとめて保存する。
 * base_updated_at が指定されていて、シート上の updated_at と違えば（相手が先に更新）全体を中止して conflicts を返す。
 */
function save_(changes, user) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const cache = {};
    function load(sheetKey) {
      if (!cache[sheetKey]) {
        const def = SHEETS[sheetKey];
        if (!def) throw new Error('unknown sheet: ' + sheetKey);
        const sh = ss.getSheetByName(def.title);
        const values = sh.getDataRange().getValues();
        const keyCol = values[0].indexOf(KEY_COLUMN[sheetKey] || 'id');
        const index = {};
        for (let i = 1; i < values.length; i++) index[String(values[i][keyCol])] = i + 1; // 行番号
        cache[sheetKey] = { sh: sh, headers: values[0], values: values, index: index, keyCol: keyCol };
      }
      return cache[sheetKey];
    }

    // 1) 競合チェック
    const conflicts = [];
    changes.forEach(function (c) {
      const t = load(c.sheet);
      const key = String(c.row[t.headers[t.keyCol]] || '');
      const rowNo = t.index[key];
      if (rowNo && c.base_updated_at) {
        const current = String(t.values[rowNo - 1][t.headers.indexOf('updated_at')]);
        if (current !== String(c.base_updated_at)) {
          conflicts.push({ sheet: c.sheet, key: key, updated_at: current,
                           updated_by: String(t.values[rowNo - 1][t.headers.indexOf('updated_by')]) });
        }
      }
    });
    if (conflicts.length) return { ok: false, error: 'conflict', conflicts: conflicts };

    // 2) 反映
    const now = nowIso_();
    const saved = [];
    const deletes = {};
    changes.forEach(function (c) {
      const t = load(c.sheet);
      const keyName = t.headers[t.keyCol];
      if (c.op === 'delete') {
        const rowNo = t.index[String(c.row[keyName])];
        if (rowNo) (deletes[c.sheet] = deletes[c.sheet] || []).push(rowNo);
        return;
      }
      const row = Object.assign({}, c.row);
      if (!row[keyName]) row[keyName] = newId_(c.sheet);
      row.updated_at = now;
      row.updated_by = user;
      const arr = t.headers.map(function (h) { return row[h] === undefined || row[h] === null ? '' : String(row[h]); });
      const rowNo = t.index[String(row[keyName])];
      if (rowNo) {
        t.sh.getRange(rowNo, 1, 1, arr.length).setValues([arr]);
      } else {
        t.sh.appendRow(arr);
        t.index[String(row[keyName])] = t.sh.getLastRow();
      }
      saved.push({ sheet: c.sheet, row: row });
    });
    // 行削除は下から
    Object.keys(deletes).forEach(function (k) {
      deletes[k].sort(function (a, b) { return b - a; }).forEach(function (r) { cache[k].sh.deleteRow(r); });
    });
    return { ok: true, saved: saved, now: now };
  } finally {
    lock.releaseLock();
  }
}

// ───────────────────────── ヘルパー ─────────────────────────
function readSheet_(key) {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(SHEETS[key].title);
  const values = sh.getDataRange().getDisplayValues();
  const headers = values.shift();
  return values.filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    const o = {};
    headers.forEach(function (h, i) { o[h] = r[i]; });
    return o;
  });
}

function readMenus_(from, to) {
  return readSheet_('menus').filter(function (m) {
    return (!from || m.date >= from) && (!to || m.date <= to);
  });
}

function newId_(sheetKey) {
  return (ID_PREFIX[sheetKey] || 'id') + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
}

function nowIso_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', "yyyy-MM-dd'T'HH:mm:ss.SSS");
}

function todayStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyy-MM-dd');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
