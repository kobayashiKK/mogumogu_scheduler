// 画面遷移（タブ＋編集対象）の小さな状態
import { useSyncExternalStore } from 'react';

export type Tab = 'menu' | 'week' | 'stocks' | 'ingredients' | 'settings';
export interface NavState {
  tab: Tab;
  /** 編集中の行 ID。'new' なら新規 */
  edit?: string;
  /** 新規登録フォームに入れておく名称 */
  name?: string;
}

let state: NavState = { tab: 'menu' };
const listeners = new Set<() => void>();

export const nav = {
  get: () => state,
  go(next: NavState) {
    state = next;
    listeners.forEach((l) => l());
    window.scrollTo(0, 0);
  },
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export function useNav() {
  const s = useSyncExternalStore(nav.subscribe, nav.get);
  return { ...s, go: nav.go };
}
