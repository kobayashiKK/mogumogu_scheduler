import { useMemo } from 'react';
import { makeCtx, newFoodDates } from './checks';
import { useStore } from './store';
/** 画面で使うチェック用コンテキスト（データが変わったときだけ作り直す） */
export function useCtx() {
    const data = useStore((s) => s.data);
    return useMemo(() => {
        const ctx = makeCtx(data);
        return { ctx, nfd: newFoodDates(ctx) };
    }, [data]);
}
