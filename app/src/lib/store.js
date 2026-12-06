// アプリ全体の状態。変更はまず端末内に「未保存の変更」として貯め、保存ボタンでまとめて送る。
import { useSyncExternalStore } from 'react';
import { ApiError, createApi } from './api';
import { addDays, today, weekStart } from './dates';
const CONN_KEY = 'mogumogu.conn';
const CACHE_KEY = 'mogumogu.cache';
const empty = { ingredients: [], stocks: [], menus: [], meal_counts: [], settings: [] };
const keyCol = (sheet) => (sheet === 'settings' ? 'key' : 'id');
const pkey = (sheet, id) => `${sheet}:${id}`;
function loadJson(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    }
    catch {
        return null;
    }
}
class Store {
    state;
    listeners = new Set();
    api = null;
    toastTimer;
    constructor() {
        const conn = loadJson(CONN_KEY);
        const cache = loadJson(CACHE_KEY);
        this.state = {
            conn,
            data: cache?.data ?? empty,
            pending: cache?.pending ?? {},
            loaded: cache?.loaded ?? null,
            loading: false,
            saving: false,
            error: null,
            conflicts: null,
            toast: null,
        };
        if (conn)
            this.api = createApi(conn);
    }
    getState = () => this.state;
    subscribe = (fn) => {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    };
    set(patch, persist = false) {
        this.state = { ...this.state, ...patch };
        if (persist) {
            const { data, pending, loaded } = this.state;
            try {
                localStorage.setItem(CACHE_KEY, JSON.stringify({ data, pending, loaded }));
            }
            catch {
                /* 容量オーバー時はキャッシュしない */
            }
        }
        this.listeners.forEach((l) => l());
    }
    toast(msg) {
        window.clearTimeout(this.toastTimer);
        this.set({ toast: msg });
        this.toastTimer = window.setTimeout(() => this.set({ toast: null }), 2500);
    }
    clearError() {
        this.set({ error: null });
    }
    // ───────── 接続 ─────────
    async connect(conn) {
        const api = createApi(conn);
        await api.ping(); // 失敗したら例外
        localStorage.setItem(CONN_KEY, JSON.stringify(conn));
        localStorage.removeItem(CACHE_KEY);
        this.api = api;
        this.set({ conn, data: empty, pending: {}, loaded: null }, true);
        await this.reload(true);
    }
    disconnect() {
        localStorage.removeItem(CONN_KEY);
        localStorage.removeItem(CACHE_KEY);
        this.api = null;
        this.set({ conn: null, data: empty, pending: {}, loaded: null });
    }
    setUser(user) {
        if (!this.state.conn)
            return;
        const conn = { ...this.state.conn, user };
        localStorage.setItem(CONN_KEY, JSON.stringify(conn));
        this.set({ conn });
    }
    // ───────── 読込 ─────────
    /** 表示週の前後2週を読み込む。discardPending=false なら未保存の変更を最新データの上に載せ直す */
    async reload(discardPending = false, around = today()) {
        if (!this.api)
            return;
        const from = addDays(weekStart(around), -14);
        const to = addDays(weekStart(around), 20);
        this.set({ loading: true, error: null });
        try {
            const data = await this.api.getAll(from, to);
            let pending = this.state.pending;
            if (discardPending) {
                pending = {};
            }
            else {
                // 最新の updated_at を基準にし直す（＝上書きする）
                pending = Object.fromEntries(Object.entries(pending).map(([k, c]) => {
                    const cur = data[c.sheet].find((r) => r[keyCol(c.sheet)] === c.row[keyCol(c.sheet)]);
                    return [k, { ...c, base_updated_at: cur?.updated_at }];
                }));
                data.menus = mergePending(data.menus, pending, 'menus');
                for (const s of ['ingredients', 'stocks', 'meal_counts', 'settings']) {
                    data[s] = mergePending(data[s], pending, s);
                }
            }
            this.set({ data, pending, loaded: { from, to }, loading: false, conflicts: null }, true);
        }
        catch (e) {
            this.set({ loading: false, error: errMsg(e) });
        }
    }
    /** 表示したい期間の献立が未読込なら追加で読む */
    async ensureMenus(date) {
        if (!this.api)
            return;
        const from = addDays(weekStart(date), -7);
        const to = addDays(weekStart(date), 13);
        const loaded = this.state.loaded;
        if (loaded && from >= loaded.from && to <= loaded.to)
            return;
        try {
            const menus = await this.api.getMenus(from, to);
            const pendingIds = new Set(Object.values(this.state.pending).filter((c) => c.sheet === 'menus').map((c) => c.row.id));
            const keep = this.state.data.menus.filter((m) => m.date < from || m.date > to || pendingIds.has(m.id));
            const keepIds = new Set(keep.map((m) => m.id));
            const merged = [...keep, ...menus.filter((m) => !keepIds.has(m.id))];
            const newLoaded = loaded
                ? { from: from < loaded.from ? from : loaded.from, to: to > loaded.to ? to : loaded.to }
                : { from, to };
            this.set({ data: { ...this.state.data, menus: merged }, loaded: newLoaded }, true);
        }
        catch (e) {
            this.set({ error: errMsg(e) });
        }
    }
    // ───────── 編集（端末内） ─────────
    upsert(sheet, row) {
        const r = row;
        const id = r[keyCol(sheet)];
        const list = this.state.data[sheet];
        const idx = list.findIndex((x) => x[keyCol(sheet)] === id);
        const next = idx >= 0 ? list.map((x, i) => (i === idx ? r : x)) : [...list, r];
        const k = pkey(sheet, id);
        const prev = this.state.pending[k];
        const base = prev ? prev.base_updated_at : idx >= 0 ? list[idx].updated_at || undefined : undefined;
        const pending = { ...this.state.pending, [k]: { sheet, op: 'upsert', row: r, base_updated_at: base } };
        this.set({ data: { ...this.state.data, [sheet]: next }, pending }, true);
    }
    remove(sheet, id) {
        const list = this.state.data[sheet];
        const cur = list.find((x) => x[keyCol(sheet)] === id);
        if (!cur)
            return;
        const k = pkey(sheet, id);
        const prev = this.state.pending[k];
        const pending = { ...this.state.pending };
        const isLocalOnly = !cur.updated_at; // まだ一度も保存していない行
        if (isLocalOnly)
            delete pending[k];
        else
            pending[k] = { sheet, op: 'delete', row: cur, base_updated_at: prev ? prev.base_updated_at : cur.updated_at };
        this.set({ data: { ...this.state.data, [sheet]: list.filter((x) => x[keyCol(sheet)] !== id) }, pending }, true);
    }
    // ───────── 保存 ─────────
    async save(force = false) {
        if (!this.api || !this.state.conn)
            return;
        const changes = Object.values(this.state.pending).map((c) => (force ? { ...c, base_updated_at: undefined } : c));
        if (!changes.length)
            return;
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
                const list = data[s.sheet];
                const k = keyCol(s.sheet);
                data[s.sheet] = list.map((x) => (x[k] === s.row[k] ? s.row : x));
            }
            this.set({ data, pending: {}, saving: false, conflicts: null }, true);
            this.toast('保存しました');
        }
        catch (e) {
            this.set({ saving: false, error: errMsg(e) });
        }
    }
    dismissConflicts() {
        this.set({ conflicts: null });
    }
}
function mergePending(rows, pending, sheet) {
    const k = keyCol(sheet);
    let out = rows;
    for (const c of Object.values(pending)) {
        if (c.sheet !== sheet)
            continue;
        out = out.filter((r) => r[k] !== c.row[k]);
        if (c.op === 'upsert')
            out.push(c.row);
    }
    return out;
}
function errMsg(e) {
    if (e instanceof ApiError)
        return e.message;
    return e instanceof Error ? e.message : String(e);
}
export const store = new Store();
export function useStore(selector) {
    return useSyncExternalStore(store.subscribe, () => selector(store.getState()));
}
