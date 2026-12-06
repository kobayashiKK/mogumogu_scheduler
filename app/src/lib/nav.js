// 画面遷移（タブ＋編集対象）の小さな状態
import { useSyncExternalStore } from 'react';
let state = { tab: 'menu' };
const listeners = new Set();
export const nav = {
    get: () => state,
    go(next) {
        state = next;
        listeners.forEach((l) => l());
        window.scrollTo(0, 0);
    },
    subscribe(fn) {
        listeners.add(fn);
        return () => listeners.delete(fn);
    },
};
export function useNav() {
    const s = useSyncExternalStore(nav.subscribe, nav.get);
    return { ...s, go: nav.go };
}
