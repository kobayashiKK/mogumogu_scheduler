import { useState } from 'react';
import { Sheet, StockChip } from '../components/ui';
import { newIngredientsOn, type Ctx } from '../lib/checks';
import { labelMD, today } from '../lib/dates';
import { isEaten, isStockKept, menusOf, stockIngredients, usedQty } from '../lib/model';
import { applyRecords, recordedCtx, unrecordedMeals, type Eaten, type Reaction, type RecordInput } from '../lib/record';
import { store } from '../lib/store';
import type { Menu } from '../lib/types';
import { useCtx } from '../lib/useCtx';

type Answer = { eaten: Eaten; reaction: Reaction };

/**
 * 在庫を変えずに記録するか（あとから記録するときだけ）。全体で選び、ストックごとに変えられる
 */
function useKeep(initial: boolean) {
  const [all, setAllState] = useState(initial);
  const [each, setEach] = useState<Record<string, boolean>>({});
  return {
    all,
    of: (stockId: string) => each[stockId] ?? all,
    setAll: (v: boolean) => { setAllState(v); setEach({}); },
    setOne: (stockId: string, v: boolean) => setEach((s) => ({ ...s, [stockId]: v })),
  };
}
type Keep = ReturnType<typeof useKeep>;

function KeepSwitch({ keep }: { keep: Keep }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div className="radio">
        <button className={keep.all ? '' : 'on'} onClick={() => keep.setAll(false)}>在庫も減らす</button>
        <button className={keep.all ? 'on' : ''} onClick={() => keep.setAll(true)}>在庫は変えない</button>
      </div>
      <p className="muted" style={{ marginTop: 5 }}>もう実物に合わせて在庫を直してあるときは「在庫は変えない」。ストックごとにも下で選べます。</p>
    </div>
  );
}

/** 品ごとの答え。まだ選んでいなければ記録済みの内容、未記録なら「食べた・問題なし」 */
function useAnswers() {
  const [state, setState] = useState<Record<string, Answer>>({});
  const get = (m: Menu): Answer => state[m.id] ?? {
    eaten: !m.eaten || m.eaten === 'planned' ? 'eaten' : m.eaten,
    reaction: (m.reaction || 'none') as Reaction,
  };
  return {
    toInput: (m: Menu): RecordInput => ({ menu: m, ...get(m) }),
    set: (m: Menu, patch: Partial<Answer>) => setState((s) => ({ ...s, [m.id]: { ...get(m), ...patch } })),
  };
}

function commit(r: ReturnType<typeof applyRecords>, msg: string) {
  r.menus.forEach((m) => store.upsert('menus', m));
  r.stocks.forEach((s) => store.upsert('stocks', s));
  r.ingredients.forEach((i) => store.upsert('ingredients', i));
  store.toast(msg);
}

/** 1品の記録（食べた・残した・食べなかった、はじめての食材なら反応） */
function RecordItem({ ctx, input, news, onChange }: {
  ctx: Ctx; input: RecordInput; news: Map<string, number>; onChange: (patch: Partial<Answer>) => void;
}) {
  const { menu: m, eaten, reaction } = input;
  const s = ctx.stocks.get(m.stock_id);
  if (!s) return null;
  const newNames = stockIngredients(s, ctx.ings).filter((i) => news.has(i.id)).map((i) => i.name);
  const ate = isEaten({ eaten });
  return (
    <div className="card" style={newNames.length ? { borderColor: '#ff6a00' } : undefined}>
      <StockChip stock={s} ings={ctx.ings} isNew={newNames.length > 0} qty={Number(m.qty) || 1} />
      <div className="rx">
        {([['eaten', '食べた'], ['partial', '少し残した'], ['skipped', '食べなかった']] as const).map(([k, l]) => (
          <button key={k} className={eaten === k ? 'on' : ''} onClick={() => onChange({ eaten: k })}>{l}</button>
        ))}
      </div>
      {newNames.length > 0 && ate && (
        <>
          <div className="muted" style={{ margin: '8px 0 0' }}>はじめての「{newNames.join('・')}」：反応は？（後から変更できます）</div>
          <div className="rx">
            <button className={reaction === 'none' ? 'on' : ''} onClick={() => onChange({ reaction: 'none' })}>問題なし</button>
            <button className={reaction === 'watch' ? 'on-w' : ''} onClick={() => onChange({ reaction: 'watch' })}>様子見</button>
            <button className={reaction === 'ng' ? 'on-r' : ''} onClick={() => onChange({ reaction: 'ng' })}>反応あり(NG)</button>
          </div>
        </>
      )}
    </div>
  );
}

/** 記録すると変わるもの（在庫の前→後、食材の初回日と状態） */
function RecordPreview({ ctx, inputs, result, keep }: {
  ctx: Ctx; inputs: RecordInput[]; result: ReturnType<typeof applyRecords>; keep?: Keep;
}) {
  // 在庫を減らすか選べるストック＝これから「食べた」にするもの
  const choosable = new Set(keep ? inputs.filter((x) => isEaten(x) && !usedQty(x.menu)).map((x) => x.menu.stock_id) : []);
  const changed = new Map(result.stocks.map((s) => [s.id, s]));
  const ids = [...new Set([...choosable, ...changed.keys()])].filter((id) => ctx.stocks.has(id));
  return (
    <div className="auto">
      {ids.length === 0 && result.ingredients.length === 0 && '在庫・食材の変更はありません'}
      {ids.map((id) => {
        const s = ctx.stocks.get(id)!;
        const kept = !!keep?.of(id);
        return (
          <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '2px 0' }}>
            <span style={{ flex: 1 }}>
              在庫：{s.name} {changed.has(id) ? `${s.quantity} → ${changed.get(id)!.quantity}` : `${s.quantity}（変えない）`}
            </span>
            {keep && choosable.has(id) && (
              <button className="eatbtn" aria-label={`${s.name}の在庫を${kept ? '減らす' : '変えない'}`} onClick={() => keep.setOne(id, !kept)}>
                {kept ? '減らすに変更' : '変えないに変更'}
              </button>
            )}
          </div>
        );
      })}
      {result.ingredients.map((i) => (
        <div key={i.id}>
          {i.name}：初回日 {i.first_date}・{{ tried: '既食', watching: '様子見', ng: 'NG（以後エラー表示）' }[i.status as string] ?? i.status}
        </div>
      ))}
    </div>
  );
}

export function EatenSheet({ date, meal, onClose }: { date: string; meal: number; onClose: () => void }) {
  const { ctx } = useCtx();
  const { toInput, set } = useAnswers();
  const menus = menusOf(ctx.data, date, meal);
  const late = date < today(); // あとから記録するとき
  const keep = useKeep(menus.some(isStockKept));
  const inputs = menus.map((m) => ({ ...toInput(m), keepStock: late && keep.of(m.stock_id) }));
  const news = newIngredientsOn(recordedCtx(ctx, inputs), date);
  const result = applyRecords(ctx, inputs);

  return (
    <Sheet onClose={onClose}>
      <h2>{labelMD(date)} {meal}回目 の記録</h2>
      {late && <KeepSwitch keep={keep} />}
      {inputs.map((x) => <RecordItem key={x.menu.id} ctx={ctx} input={x} news={news} onChange={(p) => set(x.menu, p)} />)}
      <RecordPreview ctx={ctx} inputs={inputs} result={result} keep={late ? keep : undefined} />
      <div className="btnrow">
        <button className="btn btn-sec" onClick={onClose}>キャンセル</button>
        <button className="btn btn-pri" onClick={() => { commit(result, '記録しました'); onClose(); }}>記録する</button>
      </div>
    </Sheet>
  );
}

/** 昨日までの未記録の回をまとめて記録する */
export function EatenBulkSheet({ onClose }: { onClose: () => void }) {
  const { ctx } = useCtx();
  const { toInput, set } = useAnswers();
  const keep = useKeep(false);
  const [later, setLater] = useState<Record<string, boolean>>({}); // 「あとで」にした回
  const meals = unrecordedMeals(ctx).map((u) => ({ ...u, key: `${u.date}:${u.meal}` }));
  const targets = meals.filter((u) => !later[u.key]);
  const inputs = targets.flatMap((u) => u.menus.map((m) => ({ ...toInput(m), keepStock: keep.of(m.stock_id) })));
  const after = recordedCtx(ctx, inputs);
  const result = applyRecords(ctx, inputs);

  return (
    <Sheet onClose={onClose}>
      <h2>未記録の回をまとめて記録</h2>
      <p className="muted">食べなかったものや残したものだけ直してください。「あとで」にした回は今回は記録しません。</p>
      <div style={{ marginTop: 10 }}><KeepSwitch keep={keep} /></div>
      {meals.map((u) => {
        const news = newIngredientsOn(after, u.date);
        return (
          <div key={u.key} style={{ marginTop: 12 }}>
            <div className="meal-h">
              <b>{labelMD(u.date)} {u.meal}回目</b>
              <button className="eatbtn" style={{ marginLeft: 'auto' }} aria-label={`${labelMD(u.date)} ${u.meal}回目を${later[u.key] ? '記録する' : 'あとで記録する'}`}
                onClick={() => setLater({ ...later, [u.key]: !later[u.key] })}>
                {later[u.key] ? '記録する' : 'あとで'}
              </button>
            </div>
            {later[u.key]
              ? <p className="muted" style={{ margin: '6px 11px' }}>今回は記録しません</p>
              : u.menus.map((m) => <RecordItem key={m.id} ctx={ctx} input={toInput(m)} news={news} onChange={(p) => set(m, p)} />)}
          </div>
        );
      })}
      <div style={{ margin: '12px 0' }}><RecordPreview ctx={ctx} inputs={inputs} result={result} keep={keep} /></div>
      <div className="btnrow sheet-foot">
        <button className="btn btn-sec" onClick={onClose}>キャンセル</button>
        <button className="btn btn-pri" disabled={targets.length === 0} onClick={() => { commit(result, `${targets.length}回分を記録しました`); onClose(); }}>
          {targets.length}回分を記録する
        </button>
      </div>
    </Sheet>
  );
}
