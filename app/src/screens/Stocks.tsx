import { useMemo, useState } from 'react';
import { Dialog, IngredientPill, Radio, Sheet } from '../components/ui';
import { addDays, labelMD, today } from '../lib/dates';
import { newId } from '../lib/ids';
import {
  amountLabel, ingredientMap, isDraft, isTrue, isUnmade, madeInfo, plannedCount, shortageDate, staleDays, stockIngredients, stockTags,
} from '../lib/model';
import { useNav } from '../lib/nav';
import { store, useStore } from '../lib/store';
import type { Ingredient, Nutrition, Stock } from '../lib/types';
import { ALLERGEN_LABEL, KIND_LABEL, NUTRITION_LABEL, SLOTS } from '../lib/types';

type KindFilter = 'all' | Stock['kind'] | 'short';
type Sort = 'made' | 'name' | 'remain';

export function StockList() {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const ings = useMemo(() => ingredientMap(data), [data]);
  const [kind, setKind] = useState<KindFilter>('all');
  const [sort, setSort] = useState<Sort>('made');
  const [showInactive, setShowInactive] = useState(false);
  const stale = staleDays(data);

  const rows = data.stocks
    .filter((s) => showInactive || isTrue(s.active) || s.active === '')
    .map((s) => ({ s, qty: Number(s.quantity) || 0, planned: plannedCount(data, s.id) }))
    .map((r) => ({ ...r, remain: r.qty - r.planned }))
    .filter((r) => (kind === 'all' ? true : kind === 'short' ? r.remain <= 0 : r.s.kind === kind))
    .sort((a, b) =>
      sort === 'name' ? a.s.name.localeCompare(b.s.name, 'ja')
        : sort === 'remain' ? a.remain - b.remain
          : (a.s.made_date || '9999').localeCompare(b.s.made_date || '9999'),
    );

  function adjust(s: Stock, d: number) {
    const before = Number(s.quantity) || 0;
    const q = Math.max(0, before + d);
    // 在庫0から増やした＝新しく作った、とみなして作成日を今日にする
    const made = before === 0 && q > 0 ? { made_date: today(), active: 'TRUE' } : {};
    store.upsert('stocks', { ...s, ...made, quantity: String(q) });
  }

  // 作るものリスト：予定に対して在庫が足りないストック（使い切りも含む）
  const t0 = today();
  const toMake = data.stocks
    .map((s) => {
      const need = plannedCount(data, s.id) - (Number(s.quantity) || 0);
      // 仮ストック（まだ作っていないもの）は最初の予定の日、それ以外は在庫が尽きて足りなくなる最初の日
      const first = need <= 0 ? undefined : isUnmade(s)
        ? data.menus.filter((m) => m.stock_id === s.id && m.date >= t0 && (m.eaten === 'planned' || !m.eaten)).map((m) => m.date).sort()[0]
        : shortageDate(data, s.id);
      return { s, need, first };
    })
    .filter((r) => r.need > 0)
    .sort((a, b) => (a.first ?? '').localeCompare(b.first ?? ''));

  function made(s: Stock, n: number) {
    const before = Number(s.quantity) || 0;
    store.upsert('stocks', { ...s, quantity: String(before + n), made_date: today(), active: 'TRUE' });
    store.toast(`${s.name} を ${n}個 追加しました`);
  }

  return (
    <div className="content">
      <div className="card tomake">
        <b>作るものリスト</b>
        <span className="muted">（予定に対して在庫が足りない分）</span>
        {toMake.length === 0 && (
          <div className="muted" style={{ marginTop: 4 }}>今は作るものはありません。在庫が足りない予定を献立に入れると、ここに出ます。</div>
        )}
        {toMake.map(({ s, need, first }) => (
          <div className="kv" key={s.id}>
            <span>
              {s.name}{isUnmade(s) && <span className="tag t-draft">仮</span>} <b className="neg">あと{need}個</b>
              {first && <><br /><small className="muted">{isUnmade(s) ? '最初の予定' : '足りなくなる日'} {labelMD(first)}{first <= addDays(t0, 1) ? '（もうすぐ）' : ''}</small></>}
            </span>
            {isDraft(s)
              ? <button className="btn btn-sec" style={{ padding: '4px 10px' }} onClick={() => nav.go({ tab: 'stocks', edit: s.id })}>食材を登録</button>
              : <button className="btn btn-sec" style={{ padding: '4px 10px' }} onClick={() => made(s, need)}>作った（＋{need}）</button>}
          </div>
        ))}
      </div>
      <div className="filters">
        {([['all', 'すべて'], ['single', '単品'], ['homemade', '手作りミックス'], ['commercial', '市販品'], ['short', '残0以下']] as const).map(([k, l]) => (
          <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
        ))}
      </div>
      <div className="filters">
        {([['made', '作成日が古い順'], ['name', '名前順'], ['remain', '残が少ない順']] as const).map(([k, l]) => (
          <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>{l}</button>
        ))}
        <button className={showInactive ? 'on' : ''} onClick={() => setShowInactive(!showInactive)}>使い切った物も表示</button>
      </div>
      {rows.length === 0 && <p className="muted center" style={{ padding: 24 }}>ストックがありません。右上の「＋登録」から追加してください。</p>}
      {rows.map(({ s, qty, planned, remain }) => {
        const mi = madeInfo(s, stale);
        const t = stockTags(s, ings);
        const inactive = !(isTrue(s.active) || s.active === '');
        return (
          <div className="card" key={s.id} style={inactive ? { opacity: 0.5 } : remain < 0 ? { borderColor: '#e57368' } : undefined}>
            <button className="t" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav.go({ tab: 'stocks', edit: s.id })}>
              <b>{s.name}</b>
              {isUnmade(s) && <span className="tag t-draft">仮</span>}
              {t.isNew && <span className="tag t-new">NEW</span>}
              {t.allergens.filter((a) => a !== '魚').map((a) => <span key={a} className="tag t-alg">{a}</span>)}
              <span className={`kind k-${s.kind}`}>{KIND_LABEL[s.kind] ?? s.kind}</span>
              <span className="muted">›</span>
            </button>
            <div className="ings">
              {stockIngredients(s, ings).map((i) => <IngredientPill key={i.id} ing={i} />)}
              {isDraft(s) && <span className="muted">仮ストックです。タップして食材を登録すると、チェックが効くようになります</span>}
            </div>
            <div className="meta">
              <span>{amountLabel(s)} · <span className={mi.old ? 'old' : ''}>{mi.label}</span></span>
              <span className="qty">予定{planned} <span className={remain < 0 ? 'neg' : ''}>残{remain}</span></span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
              <span className="muted">在庫</span>
              <span className="stepper">
                <button aria-label={`${s.name}を1減らす`} onClick={() => adjust(s, -1)}>−</button>
                <span>{qty}個</span>
                <button aria-label={`${s.name}を1増やす`} onClick={() => adjust(s, 1)}>＋</button>
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

const emptyStock = (): Stock => ({
  id: newId('stk'), name: '', kind: 'single', ingredient_ids: '', slots: '', amount: '', unit: 'g', quantity: '1',
  made_date: today(), stage_index: '', active: 'TRUE', note: '', updated_at: '', updated_by: '',
});

export function StockForm({ id, name }: { id: string; name?: string }) {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const ings = useMemo(() => ingredientMap(data), [data]);
  const original = id === 'new' ? null : data.stocks.find((s) => s.id === id) ?? null;
  const [f, setF] = useState<Stock>(() => original ?? { ...emptyStock(), name: name ?? '' });
  const [picker, setPicker] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof Stock>(k: K, v: Stock[K]) => setF({ ...f, [k]: v });
  const picked = stockIngredients(f, ings);
  const slots = f.slots ? f.slots.split(',') : [];
  const tags = stockTags(f, ings);
  const nutLabels = [...new Set(picked.map((i) => i.nutrition).filter(Boolean))].map((n) => NUTRITION_LABEL[n as keyof typeof NUTRITION_LABEL]);

  function toggleSlot(s: string) {
    const next = slots.includes(s) ? slots.filter((x) => x !== s) : [...slots, s];
    set('slots', SLOTS.map((x) => x.key).filter((k) => next.includes(k)).join(','));
  }

  function save() {
    if (!f.name.trim()) return setError('名称を入力してください');
    if (picked.length === 0) return setError('構成食材を1つ以上選んでください');
    store.upsert('stocks', { ...f, name: f.name.trim() });
    nav.go({ tab: 'stocks' });
  }

  function deactivate() {
    store.upsert('stocks', { ...f, active: 'FALSE', quantity: '0' });
    nav.go({ tab: 'stocks' });
  }

  function hardDelete() {
    if (original) store.remove('stocks', original.id);
    nav.go({ tab: 'stocks' });
  }

  const usedInMenus = original ? data.menus.some((m) => m.stock_id === original.id) : false;

  return (
    <div className="content form">
      <div className="f">
        <label className="lb" htmlFor="sname">名称 *</label>
        <input id="sname" className="in" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="例：人参玉ねぎじゃが" />
      </div>
      <div className="f">
        <label className="lb">種類 *</label>
        <Radio value={f.kind} onChange={(v) => set('kind', v)}
          options={(['single', 'homemade', 'commercial'] as const).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
      </div>
      <div className="f">
        <label className="lb">構成食材 *（タップで追加・削除）</label>
        <button type="button" className="picked" style={{ width: '100%' }} onClick={() => setPicker(true)}>
          {picked.length === 0 && <span className="muted" style={{ padding: 4 }}>＋食材を選ぶ</span>}
          {picked.map((i) => <span key={i.id} className="chip" style={{ ...pillStyle(i) }}>{i.name}</span>)}
        </button>
      </div>
      <div className="f">
        <label className="lb">主に使う枠（複数可）</label>
        <div className="radio">
          {SLOTS.map((s) => (
            <button type="button" key={s.key} className={slots.includes(s.key) ? 'on' : ''} onClick={() => toggleSlot(s.key)}>{s.label}</button>
          ))}
        </div>
      </div>
      <div className="two">
        <div className="f">
          <label className="lb" htmlFor="samount">1個あたりの量</label>
          <input id="samount" className="in" inputMode="decimal" value={f.amount} onChange={(e) => set('amount', e.target.value)} placeholder="15" />
        </div>
        <div className="f">
          <label className="lb" htmlFor="sunit">単位</label>
          <select id="sunit" className="in" value={f.unit} onChange={(e) => set('unit', e.target.value)}>
            {['g', 'ml', '個', '小さじ', '大さじ', '耳かき'].map((u) => <option key={u}>{u}</option>)}
          </select>
        </div>
        <div className="f">
          <label className="lb" htmlFor="sqty">在庫数 *</label>
          <input id="sqty" className="in" inputMode="numeric" value={f.quantity} onChange={(e) => set('quantity', e.target.value.replace(/[^0-9]/g, ''))} />
        </div>
      </div>
      <div className="f">
        <label className="lb" htmlFor="smade">{f.kind === 'commercial' ? '購入日' : '作成日'}</label>
        <div style={{ display: 'flex', gap: 6 }}>
          <input id="smade" className="in" type="date" style={{ flex: 1 }} value={f.made_date} onChange={(e) => set('made_date', e.target.value)} />
          {f.made_date && <button type="button" className="btn btn-sec" style={{ padding: '4px 10px' }} onClick={() => set('made_date', '')}>まだ作ってない</button>}
        </div>
        {!f.made_date && <div className="muted" style={{ marginTop: 3 }}>未作成（空のままでOK。作るものリストの「作った」を押すと今日の日付が入ります）</div>}
      </div>
      <div className="f">
        <label className="lb" htmlFor="snote">メモ</label>
        <input id="snote" className="in" value={f.note} onChange={(e) => set('note', e.target.value)} placeholder="例：だし入り" />
      </div>

      <div className="sec">自動判定</div>
      <div className="auto">
        栄養区分：<b>{nutLabels.join(' ＋ ') || '-'}</b><br />
        アレルゲン：{tags.allergens.join('・') || 'なし'}<br />
        新食材：{tags.newNames.join('・') || 'なし'}<br />
        {tags.dislike.length > 0 && <>苦手：{tags.dislike.join('・')}<br /></>}
        {picked.some((i) => isTrue(i.solo_ng)) && <>単体NG：{picked.filter((i) => isTrue(i.solo_ng)).map((i) => i.name).join('・')}{picked.length > 1 ? '（ミックスなので OK）' : ''}</>}
      </div>

      {error && <div className="alerts"><div className="a-err">{error}</div></div>}
      <div className="btnrow">
        <button className="btn btn-sec" onClick={() => nav.go({ tab: 'stocks' })}>キャンセル</button>
        <button className="btn btn-pri" onClick={save}>{original ? '変更する' : '登録する'}</button>
      </div>
      {original && (
        <div className="btnrow">
          <button className="btn btn-danger" onClick={() => setConfirmDel(true)}>使い切り・削除</button>
        </div>
      )}
      <p className="muted" style={{ marginTop: 10 }}>※ 変更は画面下の「保存」でスプレッドシートに反映されます</p>

      {picker && <IngredientPicker selected={f.ingredient_ids} onClose={() => setPicker(false)} onChange={(v) => set('ingredient_ids', v)} />}
      {confirmDel && (
        <Dialog onClose={() => setConfirmDel(false)}>
          <h2>{f.name}</h2>
          <p>「使い切り」にすると一覧から隠れます（献立の履歴は残ります）。</p>
          <div className="btnrow"><button className="btn btn-pri" onClick={deactivate}>使い切りにする</button></div>
          {!usedInMenus && (
            <div className="btnrow"><button className="btn btn-danger" onClick={hardDelete}>完全に削除する</button></div>
          )}
          <div className="btnrow"><button className="btn btn-sec" onClick={() => setConfirmDel(false)}>やめる</button></div>
        </Dialog>
      )}
    </div>
  );
}

function pillStyle(i: Ingredient) {
  const c = { carb: '#fff1bf', protein: '#ffd9d6', vitamin: '#d8f0d4' } as Record<string, string>;
  return { background: c[i.nutrition] ?? '#eee', border: '1px solid rgba(0,0,0,.08)' };
}

export function IngredientPicker({ selected, onChange, onClose }: { selected: string; onChange: (v: string) => void; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const [q, setQ] = useState('');
  const ids = selected ? selected.split(',') : [];
  const name = q.trim();
  const exact = data.ingredients.some((i) => i.name === name);

  function quickAdd(nutrition: Nutrition) {
    const id = newId('ing');
    store.upsert('ingredients', {
      id, name, nutrition, iron: 'FALSE', allergen: '', risk: nutrition === 'protein' ? 'mid' : 'low',
      status: 'untried', first_date: '', solo_ng: 'FALSE', preference: '', stages: '', stage_index: '',
      note: '', updated_at: '', updated_by: '',
    });
    onChange([...ids, id].join(','));
    setQ('');
  }
  const list = data.ingredients
    .filter((i) => i.name.includes(q.trim()))
    .sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)) || a.name.localeCompare(b.name, 'ja'));

  function toggle(id: string) {
    onChange((ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]).join(','));
  }

  return (
    <Sheet onClose={onClose}>
      <h2>構成食材を選ぶ</h2>
      <input className="search" placeholder="食材名で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list">
        {list.map((i) => (
          <button key={i.id} className={`it${ids.includes(i.id) ? ' sel' : ''}`} onClick={() => toggle(i.id)}>
            <span className="sw" style={pillStyle(i)} />
            <span className="nm">
              {i.name} {i.status === 'untried' && <span className="tag t-new">未食</span>}
              {i.allergen && ALLERGEN_LABEL[i.allergen] && <span className="tag t-alg">{ALLERGEN_LABEL[i.allergen]}</span>}
            </span>
            <span className="st">{ids.includes(i.id) ? '✓ 選択中' : ''}</span>
          </button>
        ))}
        {list.length === 0 && !name && <p className="muted center" style={{ padding: 12 }}>見つかりません</p>}
      </div>
      {name && !exact && (
        <div className="auto" style={{ marginTop: 8 }}>
          「{name}」を新しい食材（未食）として追加：
          <div className="radio" style={{ marginTop: 6 }}>
            {(['carb', 'protein', 'vitamin'] as Nutrition[]).map((n) => (
              <button key={n} type="button" onClick={() => quickAdd(n)}>{NUTRITION_LABEL[n]}</button>
            ))}
          </div>
          <span className="muted">鉄分・アレルゲンなどは「食材」タブで後から設定</span>
        </div>
      )}
      <div className="btnrow">
        <button className="btn btn-pri" onClick={onClose}>決定（{ids.length}品）</button>
      </div>
    </Sheet>
  );
}
