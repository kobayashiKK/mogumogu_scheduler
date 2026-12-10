import { useState } from 'react';
import { Dialog } from '../components/ui';
import { today } from '../lib/dates';
import { newId } from '../lib/ids';
import { staleDays } from '../lib/model';
import { store, useStore } from '../lib/store';
import { PHASES, weaningPhase, type WeaningPhase } from '../lib/prompt';
import { ReportSheet } from './Report';
import { RulesSettings } from './RulesSettings';

export function Settings() {
  const data = useStore((s) => s.data);
  const conn = useStore((s) => s.conn);
  const pending = useStore((s) => s.pending);
  const [addOpen, setAddOpen] = useState(false);
  const [mcDate, setMcDate] = useState(today());
  const [mcCount, setMcCount] = useState(2);
  const [confirmOut, setConfirmOut] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [userName, setUserName] = useState(conn?.user ?? '');

  const history = [...data.meal_counts].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const stale = staleDays(data);
  const pendingCount = Object.keys(pending).length;

  function addCount() {
    const same = data.meal_counts.find((m) => m.start_date === mcDate);
    store.upsert('meal_counts', {
      id: same?.id ?? newId('mc'), start_date: mcDate, meals_per_day: String(mcCount), note: same?.note ?? '',
      updated_at: same?.updated_at ?? '', updated_by: same?.updated_by ?? '',
    });
    setAddOpen(false);
  }

  function setStale(v: number) {
    const cur = data.settings.find((s) => s.key === 'stale_days');
    store.upsert('settings', {
      key: 'stale_days', value: String(Math.max(1, v)), note: cur?.note ?? '作成から何日たったストックを「古い」と表示するか',
      updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '',
    });
  }

  function setPhase(v: WeaningPhase) {
    const cur = data.settings.find((s) => s.key === 'weaning_phase');
    store.upsert('settings', {
      key: 'weaning_phase', value: v, note: cur?.note ?? '離乳期 early(5-6か月) / middle(7-8) / late(9-11) / complete(12-18)',
      updated_at: cur?.updated_at ?? '', updated_by: cur?.updated_by ?? '',
    });
  }
  const phase = weaningPhase(data);

  return (
    <div className="content">
      <div className="sec">離乳期</div>
      <div className="phase-list">
        {PHASES.map((p) => (
          <button key={p.key} className={phase === p.key ? 'on' : ''} onClick={() => setPhase(p.key)}>{p.label}</button>
        ))}
      </div>
      <p className="muted">献立タブの「AI に献立を相談する文章」に使います</p>

      <div className="sec">食事回数（履歴）</div>
      {history.map((m) => (
        <div className="kv" key={m.id}>
          <span>{m.start_date.replace(/-/g, '/')} 〜</span>
          <span>
            <b>{m.meals_per_day}回食</b>
            {history.length > 1 && (
              <button className="muted" style={{ marginLeft: 12 }} aria-label="この履歴を削除" onClick={() => store.remove('meal_counts', m.id)}>✕</button>
            )}
          </span>
        </div>
      ))}
      {history.length === 0 && <p className="muted">未設定（2回食として表示）</p>}
      <button style={{ color: '#ff7a33', fontSize: 13, marginTop: 6 }} onClick={() => setAddOpen(true)}>＋ 切替を追加</button>

      <div className="sec">ストック</div>
      <div className="kv">
        <span>「古い」と表示する日数</span>
        <span className="stepper">
          <button onClick={() => setStale(stale - 1)}>−</button>
          <span>{stale}日</span>
          <button onClick={() => setStale(stale + 1)}>＋</button>
        </span>
      </div>

      <RulesSettings />

      <div className="sec">きろく</div>
      <button className="btn btn-sec" style={{ width: '100%' }} onClick={() => setReportOpen(true)}>📖 食べたもののきろくを PDF にする</button>

      <div className="sec">利用者</div>
      <div className="kv">
        <span>名前（更新者として記録）</span>
        <span style={{ display: 'flex', gap: 6 }}>
          <input className="search" style={{ width: 110, margin: 0 }} value={userName} onChange={(e) => setUserName(e.target.value)} />
          <button className="btn btn-sec" style={{ padding: '4px 10px' }} disabled={!userName.trim()} onClick={() => { store.setUser(userName.trim()); store.toast('名前を変更しました'); }}>変更</button>
        </span>
      </div>

      <div className="sec">接続</div>
      <div className="kv"><span>データ</span><span>{conn?.url === 'demo' ? 'デモモード（この端末だけ）' : 'Google スプレッドシート'}</span></div>
      <div className="kv"><span>読込済みの献立</span><span>{data.menus.length}件</span></div>
      <div className="btnrow">
        <button className="btn btn-sec" onClick={() => store.reload(false)}>最新を読み込む</button>
        <button className="btn btn-danger" onClick={() => setConfirmOut(true)}>接続を解除</button>
      </div>
      <p className="muted" style={{ marginTop: 16 }}>もぐもぐスケジューラー v1.7.1</p>

      {reportOpen && <ReportSheet onClose={() => setReportOpen(false)} />}
      {addOpen && (
        <Dialog onClose={() => setAddOpen(false)}>
          <h2>食事回数の切替を追加</h2>
          <div className="form">
            <div className="f">
              <label className="lb" htmlFor="mcdate">開始日</label>
              <input id="mcdate" className="in" type="date" value={mcDate} onChange={(e) => setMcDate(e.target.value)} />
            </div>
            <div className="radio">
              {[1, 2, 3].map((c) => (
                <button key={c} className={mcCount === c ? 'on' : ''} onClick={() => setMcCount(c)}>{c}回食</button>
              ))}
            </div>
          </div>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setAddOpen(false)}>やめる</button>
            <button className="btn btn-pri" disabled={!mcDate} onClick={addCount}>追加</button>
          </div>
        </Dialog>
      )}
      {confirmOut && (
        <Dialog onClose={() => setConfirmOut(false)}>
          <h2>接続を解除しますか？</h2>
          <p>この端末から URL・合言葉・キャッシュを消します。スプレッドシートのデータは消えません。</p>
          {pendingCount > 0 && <div className="alerts"><div className="a-warn">未保存の変更が {pendingCount} 件あります。解除すると失われます。</div></div>}
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setConfirmOut(false)}>やめる</button>
            <button className="btn btn-danger" onClick={() => store.disconnect()}>解除する</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
