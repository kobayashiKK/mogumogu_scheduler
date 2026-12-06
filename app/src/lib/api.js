import { createDemoBackend } from './demo';
export class ApiError extends Error {
}
/** Apps Script ウェブアプリへの POST。text/plain にして CORS のプリフライトを避ける */
function createGasApi(conn) {
    async function call(action, body = {}) {
        let res;
        try {
            res = await fetch(conn.url, {
                method: 'POST',
                headers: { 'Content-Type': 'text/plain;charset=utf-8' },
                body: JSON.stringify({ token: conn.token, action, ...body }),
                redirect: 'follow',
            });
        }
        catch {
            throw new ApiError('通信できませんでした。電波状況と URL を確認してください');
        }
        if (!res.ok)
            throw new ApiError(`サーバーエラー（${res.status}）`);
        let json;
        try {
            json = await res.json();
        }
        catch {
            throw new ApiError('応答を読み取れませんでした。URL が「/exec」で終わるウェブアプリ URL か確認してください');
        }
        if (!json.ok && json.error === 'unauthorized')
            throw new ApiError('合言葉が違います');
        if (!json.ok && json.error !== 'conflict')
            throw new ApiError(json.error || '不明なエラー');
        return json;
    }
    return {
        async ping() {
            await call('ping');
        },
        async getAll(from, to) {
            return call('getAll', { from, to });
        },
        async getMenus(from, to) {
            const r = await call('getMenus', { from, to });
            return r.menus;
        },
        async save(changes, user) {
            return call('save', { changes, user });
        },
    };
}
export function createApi(conn) {
    return conn.url === 'demo' ? createDemoBackend() : createGasApi(conn);
}
