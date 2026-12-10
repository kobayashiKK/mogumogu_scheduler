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
              'solo_ng', 'preference', 'stages', 'stage_index', 'note', 'updated_at', 'updated_by'],
    enums: {
      nutrition: ['carb', 'protein', 'vitamin'],
      iron: ['TRUE', 'FALSE'],
      risk: ['low', 'mid', 'high'],
      status: ['untried', 'watching', 'tried', 'ng'],
      solo_ng: ['TRUE', 'FALSE'],
      preference: ['', 'like', 'normal', 'dislike'],
    },
  },
  stocks: {
    title: 'stocks',
    headers: ['id', 'name', 'kind', 'ingredient_ids', 'slots', 'amount', 'unit', 'quantity',
              'made_date', 'stage_index', 'active', 'note', 'updated_at', 'updated_by', 'batches'],
    enums: {
      kind: ['single', 'homemade', 'commercial'],
      unit: ['g', 'ml', '個', '小さじ', '大さじ', '耳かき'],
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
  egg_yolk: ['固ゆで卵黄 耳かき1杯', '卵黄 小さじ1/4', '卵黄 小さじ1/2', '卵黄 1個分'],
  egg_whole: ['全卵 小さじ1（白身を少量追加）', '全卵 1/3個', '全卵 1/2個', '全卵 2/3個'],
  wheat: ['うどん 小さじ1（約5g）', 'うどん 10g', 'うどん 20g', 'うどん 35g', 'うどん 55g', 'うどん 1食分（後期 60〜90g）'],
  milk: ['ヨーグルト 小さじ1', 'ヨーグルト 小さじ2', 'ヨーグルト 大さじ1', 'ヨーグルト 30g', 'ヨーグルト 50g', 'ヨーグルト 80g'],
  soy: ['豆腐 小さじ1', '豆腐 10g', '豆腐 25g', '豆腐 45g'],
  nuts: ['パウダー/ペースト 耳かき1杯', '小さじ1/8', '小さじ1/4', '小さじ1/2', '小さじ1'],
};

// 食材名はぴよログの表記に合わせている（取込時に名前で突き合わせるため）
// [name, nutrition, iron, allergen, risk, solo_ng, stagesKey]
// risk: low = 野菜・果物・いも類（木・土にも新食材として入れられる）
const INITIAL_INGREDIENTS = [
  // 炭水化物（黄）
  ['白米', 'carb', false, '', 'mid', false, ''],
  ['米粉', 'carb', false, '', 'mid', false, ''],
  ['オートミール', 'carb', false, '', 'mid', false, ''],
  ['コーンスターチ', 'carb', false, '', 'mid', false, ''],
  ['うどん', 'carb', false, 'wheat', 'high', false, 'wheat'],
  ['そうめん', 'carb', false, 'wheat', 'high', false, ''],
  ['食パン', 'carb', false, 'wheat', 'high', false, ''],
  ['じゃがいも', 'carb', false, '', 'low', false, ''],
  ['さつまいも', 'carb', false, '', 'low', false, ''],
  ['里芋', 'carb', false, '', 'low', false, ''],
  ['とうもろこし', 'carb', false, '', 'low', false, ''],
  // たんぱく質（赤）
  ['卵黄', 'protein', true, 'egg', 'high', false, 'egg_yolk'],
  ['全卵', 'protein', true, 'egg', 'high', false, 'egg_whole'],
  ['豆腐', 'protein', false, 'soy', 'mid', false, 'soy'],
  ['高野豆腐', 'protein', true, 'soy', 'mid', false, ''],
  ['納豆', 'protein', true, 'soy', 'mid', false, ''],
  ['きなこ', 'protein', true, 'soy', 'mid', false, ''],
  ['豆乳', 'protein', false, 'soy', 'mid', false, ''],
  ['しらす', 'protein', false, 'fish', 'mid', false, ''],
  ['鯛', 'protein', false, 'fish', 'mid', false, ''],
  ['カレイ', 'protein', false, 'fish', 'mid', false, ''],
  ['ひらめ', 'protein', false, 'fish', 'mid', false, ''],
  ['たら', 'protein', false, 'fish', 'mid', false, ''],
  ['鮭', 'protein', false, 'fish', 'mid', false, ''],
  ['マグロ', 'protein', true, 'fish', 'mid', false, ''],
  ['カツオ', 'protein', true, 'fish', 'mid', false, ''],
  ['鶏ささみ', 'protein', false, '', 'mid', false, ''],
  ['鶏むね肉', 'protein', false, '', 'mid', false, ''],
  ['鶏レバー', 'protein', true, '', 'mid', false, ''],
  ['牛肉', 'protein', true, '', 'mid', false, ''],
  ['ヨーグルト', 'protein', false, 'milk', 'high', false, 'milk'],
  ['カッテージチーズ', 'protein', false, 'milk', 'high', false, ''],
  // ナッツ（種類ごとに管理）
  ['くるみ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['アーモンド', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['カシューナッツ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['マカダミアナッツ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['ピスタチオ', 'protein', false, 'nuts', 'high', false, 'nuts'],
  ['落花生（ピーナッツ）', 'protein', false, 'peanut', 'high', false, 'nuts'],
  // ビタミン・ミネラル（緑）野菜
  ['人参', 'vitamin', false, '', 'low', false, ''],
  ['玉ねぎ', 'vitamin', false, '', 'low', false, ''],
  ['かぼちゃ', 'vitamin', false, '', 'low', false, ''],
  ['大根', 'vitamin', false, '', 'low', false, ''],
  ['かぶ', 'vitamin', false, '', 'low', false, ''],
  ['ほうれん草', 'vitamin', true, '', 'low', false, ''],
  ['小松菜', 'vitamin', true, '', 'low', false, ''],
  ['キャベツ', 'vitamin', false, '', 'low', false, ''],
  ['白菜', 'vitamin', false, '', 'low', false, ''],
  ['トマト', 'vitamin', false, '', 'low', false, ''],
  ['ブロッコリー', 'vitamin', false, '', 'low', false, ''],
  ['冬瓜', 'vitamin', false, '', 'low', false, ''],
  ['ズッキーニ', 'vitamin', false, '', 'low', false, ''],
  ['なす', 'vitamin', false, '', 'low', false, ''],
  ['オクラ', 'vitamin', false, '', 'low', false, ''],
  ['グリンピース', 'vitamin', false, '', 'low', false, ''],
  ['青のり', 'vitamin', true, '', 'low', false, ''],
  // ビタミン・ミネラル（緑）果物
  ['バナナ', 'vitamin', false, '', 'low', false, ''],
  ['りんご', 'vitamin', false, '', 'low', false, ''],
  ['いちご', 'vitamin', false, '', 'low', false, ''],
  ['みかん', 'vitamin', false, '', 'low', false, ''],
  ['もも', 'vitamin', false, '', 'low', false, ''],
  ['梨', 'vitamin', false, '', 'low', false, ''],
  ['すいか', 'vitamin', false, '', 'low', false, ''],
  ['ブドウ', 'vitamin', false, '', 'low', false, ''],
];

const INITIAL_SETTINGS = [
  ['periodic_rules', JSON.stringify([
    { allergen: 'egg',   label: '卵',    per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'],            meal_no: 1,    enabled: true },
    { allergen: 'wheat', label: '小麦',  per_week: 3, min_gap: 2, max_gap: 3, slots: ['staple'],          meal_no: null, enabled: true },
    { allergen: 'milk',  label: '乳',    per_week: 2, min_gap: 3, max_gap: 4, slots: ['main', 'dessert'], meal_no: null, enabled: true },
    { allergen: 'soy',   label: '大豆',  per_week: 2, min_gap: 3, max_gap: 4, slots: ['main'],            meal_no: null, enabled: true },
    { allergen: 'nuts',  label: 'ナッツ', per_week: 1, min_gap: 6, max_gap: 7, slots: ['dessert', 'side'], meal_no: 1,    enabled: true, rotate: true },
  ]), '定期食材（自動配置）のルール'],
  ['new_food_rules', JSON.stringify({
    by_weekday: { mon: 'any', tue: 'any', wed: 'any', thu: 'low_only', fri: 'any', sat: 'low_only', sun: 'none' },
    max_per_day: 1,
    meal_no: 1,
    low_risk: '野菜・果物・いも類（risk=low の食材）',
  }), '新食材ルール（any=可 / low_only=リスク低のみ / none=不可）'],
  ['stale_days', '7', '作成から何日たったストックを「古い」と表示するか'],
  ['stage_advance_count', '3', '同じ段階を何回クリアしたら次段階を提案するか'],
  ['weaning_phase', 'middle', '離乳期 early(5-6か月) / middle(7-8) / late(9-11) / complete(12-18)'],
  ['weaning_targets', JSON.stringify({
    early:    { grain: 'つぶしがゆ 小さじ1から', veg_fruit: 'すりつぶし 小さじ1から', protein: '豆腐・白身魚・卵黄 小さじ1から' },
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
              String(r[5]).toUpperCase(), '', r[6] ? JSON.stringify(STAGES[r[6]]) : '', r[6] ? '0' : '', '', now, 'setup'];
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
    mcSheet.getRange(2, 1, 1, 6).setValues([[newId_('meal_counts'), todayStr_(), '2', '※開始日を実際の日に修正してください', now, 'setup']]);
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

/**
 * ぴよログの「離乳食食材リスト」から既食食材を取り込む。
 * 1. タブ「import_piyolog」を作り、A列=食材名 / B列=はじめて食べた日(yyyy-MM-dd) / C列=好き嫌い(like/normal/dislike) を貼る（1行目は見出し）
 * 2. この関数を実行 → ingredients の該当食材を「既食」にし、初回日・好き嫌いを書き込む。
 *    マスタに無い食材は追加する（栄養区分は空なので後で入力）。
 */
function importPiyolog() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName('import_piyolog');
  if (!src) throw new Error('タブ「import_piyolog」がありません');
  const rows = src.getDataRange().getDisplayValues().slice(1).filter(function (r) { return r[0]; });
  const sh = ss.getSheetByName('ingredients');
  const values = sh.getDataRange().getValues();
  const h = values[0];
  const col = function (n) { return h.indexOf(n); };
  const byName = {};
  for (let i = 1; i < values.length; i++) byName[String(values[i][col('name')])] = i;
  const now = nowIso_();
  let updated = 0, added = 0;
  rows.forEach(function (r) {
    const name = String(r[0]).trim(), date = String(r[1] || '').trim(), pref = String(r[2] || '').trim();
    let i = byName[name];
    if (i === undefined) {
      const row = h.map(function () { return ''; });
      row[col('id')] = newId_('ingredients'); row[col('name')] = name;
      row[col('iron')] = 'FALSE'; row[col('solo_ng')] = 'FALSE'; row[col('risk')] = 'mid';
      row[col('note')] = 'ぴよログから追加：栄養区分などを入力してください';
      values.push(row); i = values.length - 1; byName[name] = i; added++;
    } else { updated++; }
    values[i][col('status')] = 'tried';
    if (date) values[i][col('first_date')] = date;
    if (pref) values[i][col('preference')] = pref;
    values[i][col('updated_at')] = now; values[i][col('updated_by')] = 'piyolog';
  });
  sh.getRange(1, 1, values.length, h.length).setValues(values.map(function (r) { return r.map(String); }));
  Logger.log('取込完了：更新 ' + updated + ' 件 / 追加 ' + added + ' 件');
}

/**
 * ストックをまとめて登録する。
 * タブ「import_stocks」に次の列を貼って実行（1行目は見出し）：
 *   A 名称 / B 種類(単品・手作り・市販) / C 構成食材(「・」区切りの食材名) / D 枠(主食・主菜・副菜・デザート。空なら自動)
 *   E 1個あたりの量 / F 単位(g など) / G 在庫数 / H 作成日(yyyy-MM-dd) / I メモ
 * 食材マスタに無い食材は「未食」として追加する（栄養区分は空なので後で入力）。
 */
function importStocks() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const src = ss.getSheetByName('import_stocks');
  if (!src) throw new Error('タブ「import_stocks」がありません');
  const rows = src.getDataRange().getValues().slice(1)
    .map(function (r) { return r.map(cellToString_); })
    .filter(function (r) { return r[0]; });

  const ingSheet = ss.getSheetByName('ingredients');
  const ingVals = ingSheet.getDataRange().getValues();
  const ih = ingVals[0];
  const ic = function (n) { return ih.indexOf(n); };
  const byName = {};
  for (let i = 1; i < ingVals.length; i++) {
    byName[String(ingVals[i][ic('name')])] = { id: String(ingVals[i][ic('id')]), nutrition: String(ingVals[i][ic('nutrition')]) };
  }

  const KIND = { '単品': 'single', '手作り': 'homemade', '手作りミックス': 'homemade', 'ミックス': 'homemade', '市販': 'commercial', '市販品': 'commercial',
                 single: 'single', homemade: 'homemade', commercial: 'commercial' };
  const SLOT = { '主食': 'staple', '主菜': 'main', '副菜': 'side', 'デザート': 'dessert' };
  const AUTO_SLOT = { carb: 'staple', protein: 'main', vitamin: 'side' };
  const now = nowIso_();
  const added = [];
  const stockSheet = ss.getSheetByName('stocks');
  const sh = SHEETS.stocks.headers;
  const out = [];

  rows.forEach(function (r) {
    const names = r[2].split(/[・\/,、]/).map(function (x) { return x.trim(); }).filter(String);
    const ids = names.map(function (n) {
      if (!byName[n]) {
        const row = ih.map(function () { return ''; });
        const id = newId_('ingredients');
        row[ic('id')] = id; row[ic('name')] = n; row[ic('iron')] = 'FALSE'; row[ic('solo_ng')] = 'FALSE';
        row[ic('risk')] = 'mid'; row[ic('status')] = 'untried';
        row[ic('note')] = 'ストック取込で追加：栄養区分などを入力してください';
        row[ic('updated_at')] = now; row[ic('updated_by')] = 'import';
        ingVals.push(row);
        byName[n] = { id: id, nutrition: '' };
        added.push(n);
      }
      return byName[n].id;
    });
    let slots = r[3].split(/[・\/,、]/).map(function (x) { return SLOT[x.trim()]; }).filter(Boolean);
    if (!slots.length) {
      slots = names.map(function (n) { return AUTO_SLOT[byName[n].nutrition]; }).filter(Boolean);
      slots = slots.filter(function (x, i) { return slots.indexOf(x) === i; });
    }
    const o = {
      id: newId_('stocks'), name: r[0], kind: KIND[r[1]] || (names.length > 1 ? 'homemade' : 'single'),
      ingredient_ids: ids.join(','), slots: slots.join(','), amount: r[4], unit: r[5] || 'g', quantity: r[6] || '0',
      made_date: r[7], stage_index: '', active: 'TRUE', note: r[8] || '', updated_at: now, updated_by: 'import', batches: '',
    };
    out.push(sh.map(function (h) { return String(o[h] === undefined ? '' : o[h]); }));
  });

  if (added.length) {
    ingSheet.getRange(1, 1, ingVals.length, ih.length).setNumberFormat('@')
      .setValues(ingVals.map(function (r) { return r.map(cellToString_); }));
  }
  if (out.length) {
    stockSheet.getRange(stockSheet.getLastRow() + 1, 1, out.length, sh.length).setNumberFormat('@').setValues(out);
  }
  Logger.log('ストック取込完了：' + out.length + ' 件' + (added.length ? ' / 新しく追加した食材：' + added.join('、') : ''));
}

/** 食材マスタを初期状態に戻す（ingredients の中身を消して setup の初期データを入れ直す） */
function resetIngredients() {
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('ingredients');
  if (sh.getLastRow() > 1) sh.deleteRows(2, sh.getLastRow() - 1);
  setup();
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
      // 書式なしテキストにしてから書き込む（日付・数値の自動変換を防ぐ）
      if (rowNo) {
        t.sh.getRange(rowNo, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
      } else {
        const newRow = t.sh.getLastRow() + 1;
        t.sh.getRange(newRow, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
        t.index[String(row[keyName])] = newRow;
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
  const values = sh.getDataRange().getValues();
  const headers = values.shift().map(String);
  return values.filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    const o = {};
    headers.forEach(function (h, i) { o[h] = cellToString_(r[i]); });
    return o;
  });
}

/** シートを直接編集して日付や数値・真偽値に変換された値も文字列に戻す */
function cellToString_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Asia/Tokyo', 'yyyy-MM-dd');
  if (v === true) return 'TRUE';
  if (v === false) return 'FALSE';
  return v === null || v === undefined ? '' : String(v);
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
