import { useMemo } from 'react';
import { makeCtx, newFoodDates, type Ctx } from './checks';
import { useStore } from './store';

/** 画面で使うチェック用コンテキスト（データが変わったときだけ作り直す） */
export function useCtx(): { ctx: Ctx; nfd: Map<string, string> } {
  const data = useStore((s) => s.data);
  return useMemo(() => {
    const ctx = makeCtx(data);
    return { ctx, nfd: newFoodDates(ctx) };
  }, [data]);
}
