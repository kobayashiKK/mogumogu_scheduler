/**
 * スプレッドシート × Apps Script の JSON API（汎用テンプレート）
 *
 * 使い方
 *   1. 新しいスプレッドシート →「拡張機能」→「Apps Script」に、このファイルを丸ごと貼る
 *   2. 下の SHEETS / ID_PREFIX / KEY_COLUMN / RANGE_COLUMN をアプリに合わせて書き換える
 *   3. setup を実行（ログに合言葉が出る）→ ウェブアプリとしてデプロイ（実行ユーザー: 自分 / アクセス: 全員）
 *
 * API（すべて POST、本文は JSON 文字列、Content-Type: text/plain）
 *   { token, action: 'ping' }
 *   { token, action: 'getAll', from, to }           → { ok, <シート名>: 行[], now }
 *   { token, action: 'getRange', sheet, from, to }  → { ok, rows: 行[], now }
 *   { token, action: 'save', changes, user }        → { ok, saved, now } | { ok:false, error:'conflict', conflicts }
 *     changes = [{ sheet, op: 'upsert'|'delete', row: {列:文字列}, base_updated_at? }]
 *
 * 約束ごと
 *   - 全セルは書式なしテキスト（@）。値はすべて文字列、真偽値は 'TRUE'/'FALSE'、日付は 'YYYY-MM-DD'
 *   - 各シートの末尾 2 列は updated_at / updated_by（楽観ロックと「誰が変えたか」に使う）
 *   - 読み書きはシートの 1 行目（実際のヘッダー）を基準にする。列を増やすときは末尾に足す
 */

// ───────── アプリごとに書き換えるところ ─────────
const SHEETS = {
  items: {
    title: 'items',
    headers: ['id', 'name', 'category', 'date', 'done', 'note', 'updated_at', 'updated_by'],
    enums: { category: ['a', 'b', 'c'], done: ['TRUE', 'FALSE'] }, // 直接編集用のドロップダウン（不要なら {}）
  },
  settings: {
    title: 'settings',
    headers: ['key', 'value', 'note', 'updated_at', 'updated_by'],
    enums: {},
  },
};
const ID_PREFIX = { items: 'itm' };          // id の頭につける文字（シートごと）
const KEY_COLUMN = { settings: 'key' };      // 主キーが id 以外のシート
const RANGE_COLUMN = { items: 'date' };      // 期間で絞って読むシートと、その日付列（全件読むシートは書かない）
const TIMEZONE = 'Asia/Tokyo';
const INITIAL_SETTINGS = [
  // [key, value, note]
];
// ───────── ここまで ─────────

function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const now = nowIso_();
  Object.keys(SHEETS).forEach(function (key) {
    const def = SHEETS[key];
    let sh = ss.getSheetByName(def.title);
    if (!sh) sh = ss.insertSheet(def.title);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, def.headers.length).setValues([def.headers]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
    // 日付・数値の自動変換を防ぐため全列を書式なしテキストにする
    sh.getRange(1, 1, sh.getMaxRows(), def.headers.length).setNumberFormat('@');
    Object.keys(def.enums || {}).forEach(function (col) {
      const c = def.headers.indexOf(col) + 1;
      const rule = SpreadsheetApp.newDataValidation().requireValueInList(def.enums[col], true).setAllowInvalid(true).build();
      sh.getRange(2, c, sh.getMaxRows() - 1, 1).setDataValidation(rule);
    });
  });
  ['シート1', 'Sheet1'].forEach(function (n) {
    const s = ss.getSheetByName(n);
    if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
  });
  const setSheet = ss.getSheetByName(SHEETS.settings.title);
  if (setSheet.getLastRow() <= 1 && INITIAL_SETTINGS.length) {
    const rows = INITIAL_SETTINGS.map(function (r) { return [r[0], r[1], r[2] || '', now, 'setup']; });
    setSheet.getRange(2, 1, rows.length, 5).setValues(rows);
  }
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('APP_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    props.setProperty('APP_TOKEN', token);
  }
  Logger.log('セットアップ完了。合言葉: ' + token + '（アプリの初回接続画面で入力してください）');
}

/** 合言葉を作り直す（作り直したら各端末で入れ直す） */
function resetToken() {
  const token = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  PropertiesService.getScriptProperties().setProperty('APP_TOKEN', token);
  Logger.log('新しい合言葉: ' + token);
}

function doGet() {
  return json_({ ok: true, message: 'POST で呼び出してください' });
}

function doPost(e) {
  try {
    const req = JSON.parse((e.postData && e.postData.contents) || '{}');
    const token = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
    if (!token || req.token !== token) return json_({ ok: false, error: 'unauthorized' });

    switch (req.action) {
      case 'ping':
        return json_({ ok: true, now: nowIso_() });
      case 'getAll': {
        const out = { ok: true, now: nowIso_() };
        Object.keys(SHEETS).forEach(function (k) { out[k] = readRange_(k, req.from, req.to); });
        return json_(out);
      }
      case 'getRange':
        if (!SHEETS[req.sheet]) return json_({ ok: false, error: 'unknown sheet: ' + req.sheet });
        return json_({ ok: true, rows: readRange_(req.sheet, req.from, req.to), now: nowIso_() });
      case 'save':
        return json_(save_(req.changes || [], req.user || 'unknown'));
      default:
        return json_({ ok: false, error: 'unknown action: ' + req.action });
    }
  } catch (err) {
    return json_({ ok: false, error: String((err && err.stack) || err) });
  }
}

/** まとめて保存。1 件でも競合があれば何も書かずに競合を返す */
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
        const headers = values[0].map(String);
        const keyCol = headers.indexOf(KEY_COLUMN[sheetKey] || 'id');
        const index = {};
        for (let i = 1; i < values.length; i++) index[String(values[i][keyCol])] = i + 1; // 行番号
        cache[sheetKey] = { sh: sh, headers: headers, values: values, index: index, keyCol: keyCol };
      }
      return cache[sheetKey];
    }

    // 1) 競合チェック（端末が読んだときの updated_at と今の値が違えば競合）
    const conflicts = [];
    changes.forEach(function (c) {
      const t = load(c.sheet);
      const key = String(c.row[t.headers[t.keyCol]] || '');
      const rowNo = t.index[key];
      if (rowNo && c.base_updated_at) {
        const cur = String(t.values[rowNo - 1][t.headers.indexOf('updated_at')]);
        if (cur !== String(c.base_updated_at)) {
          conflicts.push({ sheet: c.sheet, key: key, updated_at: cur,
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
      // シートに実際にある列だけを、その順番で書く（未知の列は捨てる・無い値は空）
      const arr = t.headers.map(function (h) { return row[h] === undefined || row[h] === null ? '' : String(row[h]); });
      const rowNo = t.index[String(row[keyName])];
      if (rowNo) {
        t.sh.getRange(rowNo, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
      } else {
        const newRow = t.sh.getLastRow() + 1;
        t.sh.getRange(newRow, 1, 1, arr.length).setNumberFormat('@').setValues([arr]);
        t.index[String(row[keyName])] = newRow;
      }
      saved.push({ sheet: c.sheet, row: row });
    });
    Object.keys(deletes).forEach(function (k) { // 行削除は下から
      deletes[k].sort(function (a, b) { return b - a; }).forEach(function (r) { cache[k].sh.deleteRow(r); });
    });
    return { ok: true, saved: saved, now: now };
  } finally {
    lock.releaseLock();
  }
}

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

function readRange_(key, from, to) {
  const col = RANGE_COLUMN[key];
  const rows = readSheet_(key);
  if (!col) return rows;
  return rows.filter(function (r) { return (!from || r[col] >= from) && (!to || r[col] <= to); });
}

/** シートを手で直して日付・数値・真偽値に変わってしまった値も文字列に戻す */
function cellToString_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, TIMEZONE, 'yyyy-MM-dd');
  if (v === true) return 'TRUE';
  if (v === false) return 'FALSE';
  return v === null || v === undefined ? '' : String(v);
}

function newId_(sheetKey) {
  return (ID_PREFIX[sheetKey] || 'id') + '_' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
}

function nowIso_() {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss.SSS");
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
