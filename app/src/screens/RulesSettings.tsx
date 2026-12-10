import { newFoodRules, periodicRules, stageAdvanceCount, stagesEnabled, WEEKDAY_KEYS, type DayRule, type NewFoodRules, type PeriodicRule } from '../lib/rules';
import { store, useStore } from '../lib/store';
import type { Slot } from '../lib/types';
import { SLOTS } from '../lib/types';

const STAGES_NOTE = '段階（量のステップアップ）の機能を使うか TRUE / FALSE';

function saveSetting(key: string, value: string, note: string) {
  const cur = store.getState().data.settings.find((s) => s.key === key);
  store.upsert('settings', { key, value, note: cur?.note || note, updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '' });
}

function Stepper({ value, onChange, min = 0, unit = '' }: { value: number; onChange: (v: number) => void; min?: number; unit?: string }) {
  return (
    <span className="stepper">
      <button onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span style={{ minWidth: 44 }}>{value}{unit}</span>
      <button onClick={() => onChange(value + 1)}>＋</button>
    </span>
  );
}

const DOW_LABEL = ['日', '月', '火', '水', '木', '金', '土'];
const DAY_RULE_LABEL: Record<DayRule, string> = { any: '可', low_only: '低のみ', none: '不可' };
const NEXT: Record<DayRule, DayRule> = { any: 'low_only', low_only: 'none', none: 'any' };

export function RulesSettings() {
  const data = useStore((s) => s.data);
  const rules = periodicRules(data);
  const nf = newFoodRules(data);
  const adv = stageAdvanceCount(data);
  const stg = stagesEnabled(data);

  const setRule = (i: number, patch: Partial<PeriodicRule>) => {
    const next = rules.map((r, j) => (j === i ? { ...r, ...patch } : r));
    saveSetting('periodic_rules', JSON.stringify(next), '定期食材（自動配置）のルール');
  };
  const setNf = (patch: Partial<NewFoodRules>) =>
    saveSetting('new_food_rules', JSON.stringify({ ...nf, ...patch }), '新食材ルール（any=可 / low_only=リスク低のみ / none=不可）');

  return (
    <>
      <div className="sec">定期食材（自動配置）</div>
      {rules.map((r, i) => (
        <div className="card" key={r.allergen} style={r.enabled ? undefined : { opacity: 0.55 }}>
          <div className="t">
            <b>{r.label}</b>
            <button className={`kind ${r.enabled ? 'k-homemade' : ''}`} onClick={() => setRule(i, { enabled: !r.enabled })}>
              {r.enabled ? 'ON' : 'OFF'}
            </button>
          </div>
          <div className="kv"><span>週の回数</span><Stepper value={r.per_week} onChange={(v) => setRule(i, { per_week: v })} unit="回" /></div>
          <div className="kv"><span>最低あける日数</span><Stepper value={r.min_gap} min={1} onChange={(v) => setRule(i, { min_gap: v })} unit="日" /></div>
          <div className="kv"><span>最大の間隔（超えたら注意）</span><Stepper value={r.max_gap} min={1} onChange={(v) => setRule(i, { max_gap: v })} unit="日" /></div>
          <div style={{ fontSize: 12, color: '#888', margin: '6px 0 3px' }}>入れる枠</div>
          <div className="radio">
            {SLOTS.map((s) => (
              <button key={s.key} className={r.slots.includes(s.key) ? 'on' : ''}
                onClick={() => {
                  const next = r.slots.includes(s.key) ? r.slots.filter((x) => x !== s.key) : [...r.slots, s.key];
                  if (next.length) setRule(i, { slots: SLOTS.map((x) => x.key).filter((k) => next.includes(k)) as Slot[] });
                }}>{s.label}</button>
            ))}
          </div>
          <div style={{ fontSize: 12, color: '#888', margin: '6px 0 3px' }}>入れる回（複数選べます）</div>
          <div className="radio">
            <button className={r.meals.length === 0 ? 'on' : ''} onClick={() => setRule(i, { meals: [] })}>指定なし</button>
            {[1, 2, 3].map((m) => (
              <button key={m} className={r.meals.includes(m) ? 'on' : ''}
                onClick={() => {
                  const next = r.meals.includes(m) ? r.meals.filter((x) => x !== m) : [...r.meals, m].sort();
                  setRule(i, { meals: next });
                }}>{m}回目</button>
            ))}
          </div>
        </div>
      ))}

      <div className="sec">新食材ルール</div>
      <div className="muted" style={{ marginBottom: 4 }}>タップで切替：可 → 低のみ（野菜・果物・いも）→ 不可</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 3 }}>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const k = WEEKDAY_KEYS[d];
          const v = nf.by_weekday[k];
          const bg = v === 'any' ? '#e5f5e5' : v === 'low_only' ? '#fff3d6' : '#fde3e3';
          return (
            <button key={k} style={{ background: bg, borderRadius: 7, padding: '6px 0', fontSize: 12 }}
              onClick={() => setNf({ by_weekday: { ...nf.by_weekday, [k]: NEXT[v] } })}>
              {DOW_LABEL[d]}<br />{DAY_RULE_LABEL[v]}
            </button>
          );
        })}
      </div>
      <div className="kv"><span>1日の新食材の上限</span><Stepper value={nf.max_per_day} min={1} onChange={(v) => setNf({ max_per_day: v })} unit="品" /></div>
      <div className="kv">
        <span>新食材を入れる回</span>
        <Stepper value={nf.meal_no} min={1} onChange={(v) => setNf({ meal_no: Math.min(3, v) })} unit="回目" />
      </div>

      <div className="sec">段階（量のステップアップ）</div>
      <div className="radio">
        <button className={stg ? 'on' : ''} onClick={() => !stg && saveSetting('stages_enabled', 'TRUE', STAGES_NOTE)}>使う</button>
        <button className={!stg ? 'on' : ''} onClick={() => stg && saveSetting('stages_enabled', 'FALSE', STAGES_NOTE)}>使わない</button>
      </div>
      <p className="muted" style={{ marginTop: 4 }}>
        {stg ? '献立カードの段階の選択・次の段階の提案・段階チェックが使えます' : '停止中です。食材の段階のデータは残っているので、「使う」にすればすぐ元に戻ります'}
      </p>
      {stg && (
        <div className="kv">
          <span>次の段階を提案するまでの回数</span>
          <Stepper value={adv} min={1} onChange={(v) => saveSetting('stage_advance_count', String(v), '同じ段階を何回クリアしたら次段階を提案するか')} unit="回" />
        </div>
      )}
    </>
  );
}
