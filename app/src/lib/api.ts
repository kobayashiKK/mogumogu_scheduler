import type { AllData, Change, Conflict, Menu, SheetName } from './types';
import { createDemoBackend } from './demo';

export interface SavedRow {
  sheet: SheetName;
  row: Record<string, string>;
}

export type SaveResult =
  | { ok: true; saved: SavedRow[]; now: string }
  | { ok: false; error: 'conflict'; conflicts: Conflict[] };

export interface Api {
  ping(): Promise<void>;
  getAll(from: string, to: string): Promise<AllData>;
  getMenus(from: string, to: string): Promise<Menu[]>;
  save(changes: Change[], user: string): Promise<SaveResult>;
}

export interface Connection {
  url: string; // 'demo' ならデモモード
  token: string;
  user: string;
}

export class ApiError extends Error {}

/** Apps Script ウェブアプリへの POST。text/plain にして CORS のプリフライトを避ける */
function createGasApi(conn: Connection): Api {
  async function call<T>(action: string, body: Record<string, unknown> = {}): Promise<T> {
    let res: Response;
    try {
      res = await fetch(conn.url, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: conn.token, action, ...body }),
        redirect: 'follow',
      });
    } catch {
      throw new ApiError('通信できませんでした。電波状況と URL を確認してください');
    }
    if (!res.ok) throw new ApiError(`サーバーエラー（${res.status}）`);
    let json: { ok: boolean; error?: string } & Record<string, unknown>;
    try {
      json = await res.json();
    } catch {
      throw new ApiError('応答を読み取れませんでした。URL が「/exec」で終わるウェブアプリ URL か確認してください');
    }
    if (!json.ok && json.error === 'unauthorized') throw new ApiError('合言葉が違います');
    if (!json.ok && json.error !== 'conflict') throw new ApiError(json.error || '不明なエラー');
    return json as T;
  }

  return {
    async ping() {
      await call('ping');
    },
    async getAll(from, to) {
      return call<AllData>('getAll', { from, to });
    },
    async getMenus(from, to) {
      const r = await call<{ menus: Menu[] }>('getMenus', { from, to });
      return r.menus;
    },
    async save(changes, user) {
      return call<SaveResult>('save', { changes, user });
    },
  };
}

export function createApi(conn: Connection): Api {
  return conn.url === 'demo' ? createDemoBackend() : createGasApi(conn);
}
