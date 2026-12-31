// アプリ全体の状態。変更はまず端末内に「未保存の変更」として貯め、保存ボタンでまとめて送る。
import { useSyncExternalStore } from 'react';
import { ApiError, createApi, type Api, type Connection } from './api';
import { addDays, today, weekStart } from './dates';
import { mergeLatest, type MergeResult } from './merge';
import type { AllData, Change, Conflict, Menu, RowBySheet, SheetName } from './types';
import { keyCol, pkey, planUndo, planUndoAll, type Origin, type UndoPlan, type UndoState } from './undo';

const CONN_KEY = 'mogumogu.conn';
const CACHE_KEY = 'mogumogu.cache';

export interface State {
  conn: Connection | null;
  data: AllData;
  /** key = sheet:id */
  pending: Record<string, Change>;
  /** 変更を始める前の行（取り消し用）。key = sheet:id */
  origin: Origin;
  /** 取り消した直後だけ出す「元に戻す」 */
  undoToast: { msg: string; prev: UndoState } | null;
  loaded: { from: string; to: string } | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  conflicts: Conflict[] | null;
  /** シートの在庫数が、変更前に見ていた数と違うときの確認。save=true なら反映したあと保存まで行う */
  stockCheck: { result: MergeResult; loaded: { from: string; to: string }; save: boolean } | null;
  toast: string | null;
}

const empty: AllData = { ingredients: [], stocks: [], menus: [], meal_counts: [], settings: [] };


function loadJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

class Store {
  private state: State;
  private listeners = new Set<() => void>();
  private api: Api | null = null;
  private toastTimer: number | undefined;
  private undoTimer: number | undefined;

  constructor() {
    const conn = loadJson<Connection>(CONN_KEY);
    const cache = loadJson<Pick<State, 'data' | 'pending' | 'loaded' | 'origin'>>(CACHE_KEY);
    this.state = {
      conn,
      data: cache?.data ?? empty,
      pending: cache?.pending ?? {},
      origin: cache?.origin ?? {},
      undoToast: null,
      loaded: cache?.loaded ?? null,
      loading: false,
      saving: false,
      error: null,
      conflicts: null,
      stockCheck: null,
      toast: null,
    };
    if (conn) this.api = createApi(conn);
  }

  getState = () => this.state;

  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  private set(patch: Partial<State>, persist = false) {
    this.state = { ...this.state, ...patch };
    if (persist) {
      const { data, pending, loaded, origin } = this.state;
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ data, pending, loaded, origin }));
      } catch {
        /* 容量オーバー時はキャッシュしない */
      }
    }
    this.listeners.forEach((l) => l());
  }

  toast(msg: string) {
    window.clearTimeout(this.toastTimer);
    this.set({ toast: msg });
    this.toastTimer = window.setTimeout(() => this.set({ toast: null }), 2500);
  }

  clearError() {
    this.set({ error: null });
  }

  // ───────── 接続 ─────────
  async connect(conn: Connection) {
    const api = createApi(conn);
    await api.ping(); // 失敗したら例外
    localStorage.setItem(CONN_KEY, JSON.stringify(conn));
    localStorage.removeItem(CACHE_KEY);
    this.api = api;
    this.set({ conn, data: empty, pending: {}, origin: {}, loaded: null }, true);
    await this.reload(true);
  }

  disconnect() {
    localStorage.removeItem(CONN_KEY);
    localStorage.removeItem(CACHE_KEY);
    this.api = null;
    this.set({ conn: null, data: empty, pending: {}, origin: {}, loaded: null });
  }

  setUser(user: string) {
    if (!this.state.conn) return;
    const conn = { ...this.state.conn, user };
    localStorage.setItem(CONN_KEY, JSON.stringify(conn));
    this.set({ conn });
  }

  // ───────── 読込 ─────────
  /** 未保存の献立の日付まで広げた読込範囲（変更前の行と比べるため） */
  private withPending(range: { from: string; to: string }) {
    const dates = Object.values(this.state.pending).filter((c) => c.sheet === 'menus').map((c) => c.row.date);
    return { from: [range.from, ...dates].sort()[0], to: [range.to, ...dates].sort().at(-1)! };
  }

  private merge(latest: AllData): MergeResult {
    return mergeLatest(this.undoState(), latest, this.state.conn?.user ?? '');
  }

  /**
   * 表示週の前後2週を読み込む。discardPending=false なら未保存の変更を最新データの上に載せ直す。
   * 変更中のストックの在庫数がシートで変わっていたら、載せ直す前に確認を出す
   */
  async reload(discardPending = false, around = today()) {
    if (!this.api) return;
    const week = { from: addDays(weekStart(around), -14), to: addDays(weekStart(around), 20) };
    const loaded = discardPending ? week : this.withPending(week);
    this.set({ loading: true, error: null });
    try {
      const latest = await this.api.getAll(loaded.from, loaded.to);
      if (discardPending) {
        this.set({ data: latest, pending: {}, origin: {}, loaded, loading: false, conflicts: null, stockCheck: null }, true);
        return;
      }
      const result = this.merge(latest);
      if (result.diffs.length) {
        this.set({ loading: false, conflicts: null, stockCheck: { result, loaded, save: false } });
        return;
      }
      this.set({ ...result.next, loaded, loading: false, conflicts: null }, true);
    } catch (e) {
      this.set({ loading: false, error: errMsg(e) });
    }
  }

  /** 期間の献立を読む（画面の状態には入れない）。端末内の未保存の変更はこちらを優先する */
  async fetchMenus(from: string, to: string): Promise<Menu[]> {
    if (!this.api) return [];
    const menus = await this.api.getMenus(from, to);
    const local = new Map(this.state.data.menus.filter((m) => m.date >= from && m.date <= to).map((m) => [m.id, m]));
    const loaded = this.state.loaded;
    // 読込済みの範囲で端末から消えている献立は除く
    const kept = menus.filter((m) => local.has(m.id) || !loaded || m.date < loaded.from || m.date > loaded.to);
    const ids = new Set(kept.map((m) => m.id));
    return [...kept.map((m) => local.get(m.id) ?? m), ...[...local.values()].filter((m) => !ids.has(m.id))];
  }

  /** 表示したい期間の献立が未読込なら追加で読む */
  async ensureMenus(date: string) {
    if (!this.api) return;
    const from = addDays(weekStart(date), -7);
    const to = addDays(weekStart(date), 13);
    const loaded = this.state.loaded;
    if (loaded && from >= loaded.from && to <= loaded.to) return;
    try {
      const menus = await this.api.getMenus(from, to);
      const pendingIds = new Set(
        Object.values(this.state.pending).filter((c) => c.sheet === 'menus').map((c) => c.row.id),
      );
      const keep = this.state.data.menus.filter((m) => m.date < from || m.date > to || pendingIds.has(m.id));
      const keepIds = new Set(keep.map((m) => m.id));
      const merged = [...keep, ...menus.filter((m) => !keepIds.has(m.id))];
      const newLoaded = loaded
        ? { from: from < loaded.from ? from : loaded.from, to: to > loaded.to ? to : loaded.to }
        : { from, to };
      this.set({ data: { ...this.state.data, menus: merged }, loaded: newLoaded }, true);
    } catch (e) {
      this.set({ error: errMsg(e) });
    }
  }

  // ───────── 編集（端末内） ─────────
  upsert<S extends SheetName>(sheet: S, row: RowBySheet[S]) {
    const r = row as unknown as Record<string, string>;
    const id = r[keyCol(sheet)];
    const list = this.state.data[sheet] as unknown as Record<string, string>[];
    const idx = list.findIndex((x) => x[keyCol(sheet)] === id);
    const next = idx >= 0 ? list.map((x, i) => (i === idx ? r : x)) : [...list, r];
    const k = pkey(sheet, id);
    const prev = this.state.pending[k];
    const base = prev ? prev.base_updated_at : idx >= 0 ? list[idx].updated_at || undefined : undefined;
    const pending = { ...this.state.pending, [k]: { sheet, op: 'upsert' as const, row: r, base_updated_at: base } };
    const origin = prev ? this.state.origin : { ...this.state.origin, [k]: idx >= 0 ? { ...list[idx] } : null };
    this.set({ data: { ...this.state.data, [sheet]: next }, pending, origin }, true);
  }

  remove(sheet: SheetName, id: string) {
    const list = this.state.data[sheet] as unknown as Record<string, string>[];
    const cur = list.find((x) => x[keyCol(sheet)] === id);
    if (!cur) return;
    const k = pkey(sheet, id);
    const prev = this.state.pending[k];
    const pending = { ...this.state.pending };
    const origin = { ...this.state.origin };
    const isLocalOnly = !cur.updated_at; // まだ一度も保存していない行
    if (isLocalOnly) {
      delete pending[k];
      delete origin[k];
    } else {
      pending[k] = { sheet, op: 'delete', row: cur, base_updated_at: prev ? prev.base_updated_at : cur.updated_at };
      if (!prev) origin[k] = { ...cur };
    }
    this.set(
      { data: { ...this.state.data, [sheet]: list.filter((x) => x[keyCol(sheet)] !== id) }, pending, origin },
      true,
    );
  }

  // ───────── 保存 ─────────
  /**
   * 在庫が動く変更を含むときは、送る前にシートの最新の在庫数と比べ、変更前に見ていた数と違えば確認を出す。
   * merge=true なら、競合した行も最新の内容に自分の変更を載せ直してから送る
   */
  async save(merge = false) {
    if (!this.api || !this.state.conn || this.state.saving) return;
    if (!Object.keys(this.state.pending).length) return;
    const checkStock = Object.values(this.state.pending).some((c) => c.sheet === 'stocks' && c.op === 'upsert');
    if (merge || checkStock) {
      this.set({ saving: true, error: null, conflicts: null });
      try {
        const base = this.state.loaded ?? { from: addDays(weekStart(today()), -14), to: addDays(weekStart(today()), 20) };
        const loaded = this.withPending(base);
        const result = this.merge(await this.api.getAll(loaded.from, loaded.to));
        if (result.diffs.length) {
          this.set({ saving: false, stockCheck: { result, loaded, save: true } });
          return;
        }
        if (merge) this.set({ ...result.next, loaded }, true);
      } catch (e) {
        this.set({ saving: false, error: errMsg(e) });
        return;
      }
    }
    await this.send();
  }

  /** 在庫の確認で「両方を反映」 */
  async acceptStockCheck() {
    const c = this.state.stockCheck;
    if (!c) return;
    this.set({ ...c.result.next, loaded: c.loaded, stockCheck: null, undoToast: null }, true);
    if (c.save) await this.send();
    else this.toast('両方の変更を反映しました（まだ保存していません）');
  }

  dismissStockCheck() {
    this.set({ stockCheck: null });
  }

  private async send() {
    if (!this.api || !this.state.conn) return;
    const changes = Object.values(this.state.pending);
    if (!changes.length) {
      this.set({ saving: false, undoToast: null });
      this.toast('保存しました');
      return;
    }
    this.set({ saving: true, error: null });
    try {
      const res = await this.api.save(changes, this.state.conn.user);
      if (!res.ok) {
        this.set({ saving: false, conflicts: res.conflicts });
        return;
      }
      // 返ってきた updated_at を反映
      const data = { ...this.state.data };
      for (const s of res.saved) {
        const list = data[s.sheet] as unknown as Record<string, string>[];
        const k = keyCol(s.sheet);
        (data as unknown as Record<string, unknown>)[s.sheet] = list.map((x) => (x[k] === s.row[k] ? s.row : x));
      }
      this.set({ data, pending: {}, origin: {}, undoToast: null, saving: false, conflicts: null }, true);
      this.toast('保存しました');
    } catch (e) {
      this.set({ saving: false, error: errMsg(e) });
    }
  }

  // ───────── 取り消し（保存前の変更） ─────────
  private undoState(): UndoState {
    const { data, pending, origin } = this.state;
    return { data, pending, origin };
  }

  /** 1 件を取り消したらどうなるか（一緒に戻すものの確認用） */
  previewUndo(key: string): UndoPlan {
    return planUndo(this.undoState(), key);
  }

  previewUndoAll(): UndoPlan {
    return planUndoAll(this.undoState());
  }

  /** 取り消しを反映する。数秒だけ「元に戻す」を出す */
  applyUndo(plan: UndoPlan, msg: string) {
    const prev = this.undoState();
    window.clearTimeout(this.undoTimer);
    this.set({ ...plan.next, undoToast: { msg, prev } }, true);
    this.undoTimer = window.setTimeout(() => this.set({ undoToast: null }), 5000);
    if (plan.needsReload) void this.reload(false);
  }

  /** 取り消しを取り消す */
  restoreUndo() {
    const t = this.state.undoToast;
    if (!t) return;
    window.clearTimeout(this.undoTimer);
    this.set({ ...t.prev, undoToast: null }, true);
  }

  dismissConflicts() {
    this.set({ conflicts: null });
  }
}

function errMsg(e: unknown): string {
  if (e instanceof ApiError) return e.message;
  return e instanceof Error ? e.message : String(e);
}

export const store = new Store();

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}

