import { useState } from 'react';
import { Sheet, StockChip } from '../components/ui';
import { newIngredientsOn } from '../lib/checks';
import { labelMD } from '../lib/dates';
import { menusOf, stockIngredients } from '../lib/model';
import { applyRecords, type Eaten, type Reaction } from '../lib/record';
import { store } from '../lib/store';
import { useCtx } from '../lib/useCtx';

export function EatenSheet({ date, meal, onClose }: { date: string; meal: number; onClose: () => void }) {
  const { ctx, nfd } = useCtx();
  const menus = menusOf(ctx.data, date, meal);
  const news = newIngredientsOn(ctx, date, nfd);
  const [state, setState] = useState(() =>
    Object.fromEntries(menus.map((m) => [m.id, {
      eaten: (m.eaten === 'planned' ? 'eaten' : m.eaten) as Eaten,
      reaction: (m.reaction || 'none') as Reaction,
    }])),
  );

  function set(id: string, patch: Partial<{ eaten: Eaten; reaction: Reaction }>) {
    setState({ ...state, [id]: { ...state[id], ...patch } });
  }

  function save() {
    const r = applyRecords(ctx, menus.map((m) => ({ menu: m, eaten: state[m.id].eaten, reaction: state[m.id].reaction })));
    r.menus.forEach((m) => store.upsert('menus', m));
    r.stocks.forEach((s) => store.upsert('stocks', s));
    r.ingredients.forEach((i) => store.upsert('ingredients', i));
    store.toast('記録しました');
    onClose();
  }

  const preview = applyRecords(ctx, menus.map((m) => ({ menu: m, eaten: state[m.id].eaten, reaction: state[m.id].reaction })));

  return (
    <Sheet onClose={onClose}>
      <h2>{labelMD(date)} {meal}回目 の記録</h2>
      {menus.map((m) => {
        const s = ctx.stocks.get(m.stock_id);
        if (!s) return null;
        const newNames = stockIngredients(s, ctx.ings).filter((i) => news.has(i.id)).map((i) => i.name);
        const st = state[m.id];
        const ate = st.eaten === 'eaten' || st.eaten === 'partial';
        return (
          <div className="card" key={m.id} style={newNames.length ? { borderColor: '#ff6a00' } : undefined}>
            <StockChip stock={s} ings={ctx.ings} isNew={newNames.length > 0} qty={Number(m.qty) || 1} />
            <div className="rx">
              {([['eaten', '食べた'], ['partial', '少し残した'], ['skipped', '食べなかった']] as const).map(([k, l]) => (
                <button key={k} className={st.eaten === k ? 'on' : ''} onClick={() => set(m.id, { eaten: k })}>{l}</button>
              ))}
            </div>
            {newNames.length > 0 && ate && (
              <>
                <div className="muted" style={{ margin: '8px 0 0' }}>はじめての「{newNames.join('・')}」：反応は？（後から変更できます）</div>
                <div className="rx">
                  <button className={st.reaction === 'none' ? 'on' : ''} onClick={() => set(m.id, { reaction: 'none' })}>問題なし</button>
                  <button className={st.reaction === 'watch' ? 'on-w' : ''} onClick={() => set(m.id, { reaction: 'watch' })}>様子見</button>
                  <button className={st.reaction === 'ng' ? 'on-r' : ''} onClick={() => set(m.id, { reaction: 'ng' })}>反応あり(NG)</button>
                </div>
              </>
            )}
          </div>
        );
      })}
      <div className="auto">
        {preview.stocks.length === 0 && preview.ingredients.length === 0 && '在庫・食材の変更はありません'}
        {preview.stocks.map((s) => {
          const before = ctx.stocks.get(s.id)!;
          return <div key={s.id}>在庫：{s.name} {before.quantity} → {s.quantity}</div>;
        })}
        {preview.ingredients.map((i) => (
          <div key={i.id}>
            {i.name}：初回日 {i.first_date}・{{ tried: '既食', watching: '様子見', ng: 'NG（以後エラー表示）' }[i.status as string] ?? i.status}
          </div>
        ))}
      </div>
      <div className="btnrow">
        <button className="btn btn-sec" onClick={onClose}>キャンセル</button>
        <button className="btn btn-pri" onClick={save}>記録する</button>
      </div>
    </Sheet>
  );
}
