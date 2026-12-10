import { useState } from 'react';
import { Dialog, Radio } from '../components/ui';
import { shortMD } from '../lib/dates';
import { newId } from '../lib/ids';
import { isTrue, nutritionStyle } from '../lib/model';
import { stagesEnabled } from '../lib/rules';
import { useNav } from '../lib/nav';
import { store, useStore } from '../lib/store';
import type { Ingredient } from '../lib/types';
import { ALLERGEN_LABEL, NUTRITION_LABEL, PREFERENCE_LABEL, STATUS_LABEL } from '../lib/types';

type Filter = 'all' | 'untried' | 'watching' | 'ng' | 'solo' | 'iron' | 'dislike';
const RISK_LABEL: Record<string, string> = { low: '低', mid: '中', high: '高', '': '-' };

export function IngredientList() {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const list = data.ingredients
    .filter((i) => i.name.includes(q.trim()))
    .filter((i) =>
      filter === 'all' ? true
        : filter === 'solo' ? isTrue(i.solo_ng)
          : filter === 'iron' ? isTrue(i.iron)
            : filter === 'dislike' ? i.preference === 'dislike'
              : filter === 'untried' ? i.status === 'untried' || i.status === ''
                : i.status === filter,
    )
    .sort((a, b) => {
      const order = { carb: 0, protein: 1, vitamin: 2, '': 3 } as Record<string, number>;
      return (order[a.nutrition] ?? 3) - (order[b.nutrition] ?? 3) || a.name.localeCompare(b.name, 'ja');
    });

  const counts = {
    tried: data.ingredients.filter((i) => i.status === 'tried').length,
    untried: data.ingredients.filter((i) => i.status === 'untried' || !i.status).length,
  };

  return (
    <div className="content">
      <input className="search" placeholder="食材名で検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="filters">
        {([['all', 'すべて'], ['untried', '未食'], ['watching', '様子見'], ['ng', 'NG'], ['dislike', '苦手'], ['solo', '単体NG'], ['iron', '鉄分']] as const).map(([k, l]) => (
          <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
        ))}
      </div>
      <p className="muted">既食 {counts.tried}品 / 未食 {counts.untried}品　右端＝新食材のリスク（低＝野菜・果物・いも：木・土も可）</p>
      <div className="list">
        {list.map((i) => (
          <button key={i.id} className="it" onClick={() => nav.go({ tab: 'ingredients', edit: i.id })}>
            <span className="sw" style={nutritionStyle(i.nutrition ? [i.nutrition] : [])} />
            <span className="nm">
              {i.name}{' '}
              {(i.status === 'untried' || !i.status) && <span className="tag t-new">未食</span>}
              {i.status === 'watching' && <span className="tag" style={{ background: '#f9a825' }}>様子見</span>}
              {i.status === 'ng' && <span className="tag t-ng">NG</span>}
              {i.preference === 'dislike' && <span className="tag t-dis">苦手</span>}
              {isTrue(i.solo_ng) && <span className="tag t-gray">単体NG</span>}
              {isTrue(i.iron) && <span className="tag t-fe">Fe</span>}
              {ALLERGEN_LABEL[i.allergen] && <span className="tag t-alg">{ALLERGEN_LABEL[i.allergen]}</span>}
              <small>
                {STATUS_LABEL[i.status] ?? '未食'}
                {i.first_date && ` · 初回 ${shortMD(i.first_date)}`}
                {!i.nutrition && ' · 栄養区分が未設定'}
              </small>
            </span>
            <span className="st">{RISK_LABEL[i.risk] ?? '-'}</span>
          </button>
        ))}
        {list.length === 0 && <p className="muted center" style={{ padding: 20 }}>該当する食材がありません</p>}
      </div>
    </div>
  );
}

const emptyIngredient = (): Ingredient => ({
  id: newId('ing'), name: '', nutrition: '', iron: 'FALSE', allergen: '', risk: 'low', status: 'untried',
  first_date: '', solo_ng: 'FALSE', preference: '', stages: '', stage_index: '', note: '', updated_at: '', updated_by: '',
});

export function IngredientForm({ id }: { id: string }) {
  const data = useStore((s) => s.data);
  const nav = useNav();
  const original = id === 'new' ? null : data.ingredients.find((i) => i.id === id) ?? null;
  const [f, setF] = useState<Ingredient>(() => original ?? emptyIngredient());
  const [error, setError] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = <K extends keyof Ingredient>(k: K, v: Ingredient[K]) => setF({ ...f, [k]: v });

  const usedBy = original ? data.stocks.filter((s) => s.ingredient_ids.split(',').includes(original.id)) : [];
  let stages: string[] = [];
  try {
    stages = f.stages ? JSON.parse(f.stages) : [];
  } catch {
    stages = [];
  }
  const stageIdx = Number(f.stage_index) || 0;

  function save() {
    const name = f.name.trim();
    if (!name) return setError('食材名を入力してください');
    if (!f.nutrition) return setError('栄養区分を選んでください');
    if (data.ingredients.some((i) => i.name === name && i.id !== f.id)) return setError('同じ名前の食材がすでにあります');
    store.upsert('ingredients', { ...f, name });
    nav.go({ tab: 'ingredients' });
  }

  function del() {
    if (original) store.remove('ingredients', original.id);
    nav.go({ tab: 'ingredients' });
  }

  return (
    <div className="content form">
      <div className="f">
        <label className="lb" htmlFor="iname">食材名 *</label>
        <input id="iname" className="in" value={f.name} onChange={(e) => set('name', e.target.value)} />
      </div>
      <div className="f">
        <label className="lb">栄養区分 *</label>
        <Radio value={f.nutrition} onChange={(v) => set('nutrition', v)}
          options={(['carb', 'protein', 'vitamin'] as const).map((k) => ({ value: k, label: NUTRITION_LABEL[k] }))} />
      </div>
      <div className="two">
        <div className="f">
          <label className="lb" htmlFor="ialg">アレルゲン</label>
          <select id="ialg" className="in" value={f.allergen} onChange={(e) => set('allergen', e.target.value)}>
            <option value="">なし</option>
            {Object.entries(ALLERGEN_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="f">
          <label className="lb" htmlFor="irisk">新食材のリスク</label>
          <select id="irisk" className="in" value={f.risk} onChange={(e) => set('risk', e.target.value as Ingredient['risk'])}>
            <option value="low">低（野菜・果物・いも）</option>
            <option value="mid">中</option>
            <option value="high">高</option>
          </select>
        </div>
      </div>
      <div className="two">
        <div className="f">
          <label className="lb" htmlFor="istatus">状態</label>
          <select id="istatus" className="in" value={f.status || 'untried'} onChange={(e) => set('status', e.target.value as Ingredient['status'])}>
            {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div className="f">
          <label className="lb" htmlFor="ifirst">初めて食べた日</label>
          <input id="ifirst" className="in" type="date" value={f.first_date} onChange={(e) => set('first_date', e.target.value)} />
        </div>
      </div>
      <div className="f">
        <label className="lb">好き嫌い（苦手は単品で入れると警告）</label>
        <Radio value={f.preference} onChange={(v) => set('preference', v)}
          options={(['like', 'normal', 'dislike', ''] as const).map((k) => ({ value: k, label: PREFERENCE_LABEL[k] === '-' ? '未設定' : PREFERENCE_LABEL[k] }))} />
      </div>
      <div className="f">
        <label className="lb">オプション</label>
        <div className="radio">
          <button type="button" className={isTrue(f.iron) ? 'on' : ''} onClick={() => set('iron', isTrue(f.iron) ? 'FALSE' : 'TRUE')}>鉄分が多い</button>
          <button type="button" className={isTrue(f.solo_ng) ? 'on' : ''} onClick={() => set('solo_ng', isTrue(f.solo_ng) ? 'FALSE' : 'TRUE')}>単体NG</button>
        </div>
      </div>
      <div className="f">
        <label className="lb" htmlFor="inote">メモ</label>
        <input id="inote" className="in" value={f.note} onChange={(e) => set('note', e.target.value)} />
      </div>

      {stages.length > 0 && stagesEnabled(data) && (
        <>
          <div className="sec">段階（量のステップアップ）</div>
          {stages.map((st, i) => (
            <button key={i} type="button" className="kv" style={{ width: '100%', fontWeight: i === stageIdx ? 'bold' : undefined, background: i === stageIdx ? '#e8f6f4' : undefined }}
              onClick={() => set('stage_index', String(i))}>
              <span>{i < stageIdx ? '✓' : i === stageIdx ? '▶' : '・'} {i + 1}. {st}</span>
              <span>{i === stageIdx ? '今の段階' : ''}</span>
            </button>
          ))}
          <p className="muted" style={{ marginTop: 4 }}>タップで今の段階を変更できます</p>
        </>
      )}

      {usedBy.length > 0 && (
        <>
          <div className="sec">この食材を含むストック</div>
          <p style={{ fontSize: 13 }}>{usedBy.map((s) => s.name).join('、')}</p>
        </>
      )}

      {error && <div className="alerts"><div className="a-err">{error}</div></div>}
      <div className="btnrow">
        <button className="btn btn-sec" onClick={() => nav.go({ tab: 'ingredients' })}>キャンセル</button>
        <button className="btn btn-pri" onClick={save}>{original ? '変更する' : '登録する'}</button>
      </div>
      {original && usedBy.length === 0 && (
        <div className="btnrow"><button className="btn btn-danger" onClick={() => setConfirmDel(true)}>削除</button></div>
      )}
      {confirmDel && (
        <Dialog onClose={() => setConfirmDel(false)}>
          <h2>「{f.name}」を削除しますか？</h2>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setConfirmDel(false)}>やめる</button>
            <button className="btn btn-danger" onClick={del}>削除する</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
