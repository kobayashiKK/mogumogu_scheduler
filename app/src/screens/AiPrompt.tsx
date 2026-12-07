import { useMemo, useRef, useState } from 'react';
import { Sheet } from '../components/ui';
import { PHASES, buildPrompt, weaningPhase } from '../lib/prompt';
import { store, useStore } from '../lib/store';

/** 生成AIのチャットに貼る「献立の相談文」を作ってコピーする */
export function AiPrompt({ date, onClose }: { date: string; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const [start, setStart] = useState(date);
  const [days, setDays] = useState(7);
  const [mode, setMode] = useState<'empty' | 'all'>('empty');
  const [newFood, setNewFood] = useState(true);
  const [note, setNote] = useState('');
  const ta = useRef<HTMLTextAreaElement>(null);

  const text = useMemo(
    () => (start ? buildPrompt(data, { start, days, mode, newFood, note }) : ''),
    [data, start, days, mode, newFood, note],
  );
  const phase = PHASES.find((p) => p.key === weaningPhase(data))!.label;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      store.toast('コピーしました。AI のチャットに貼り付けてください');
    } catch {
      // クリップボードが使えないときは全選択して手でコピーしてもらう
      ta.current?.focus();
      ta.current?.select();
      store.toast('文章を選択しました。「コピー」を押してください');
    }
  }

  async function share() {
    try {
      await navigator.share({ text });
    } catch { /* キャンセル */ }
  }

  return (
    <Sheet onClose={onClose}>
      <h2>AI に献立を相談する文章</h2>
      <p className="muted" style={{ marginBottom: 10 }}>ChatGPT や Claude などのチャットに貼ると、ストックや食材をふまえた献立を考えてもらえます。</p>
      <div className="form">
        <div className="f">
          <label className="lb" htmlFor="aistart">開始日</label>
          <input id="aistart" className="in" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="f">
          <span className="lb">日数</span>
          <div className="radio">
            {[1, 3, 7].map((d) => (
              <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>{d}日分</button>
            ))}
          </div>
        </div>
        <div className="f">
          <span className="lb">考えてもらう枠</span>
          <div className="radio">
            <button className={mode === 'empty' ? 'on' : ''} onClick={() => setMode('empty')}>空いている枠だけ</button>
            <button className={mode === 'all' ? 'on' : ''} onClick={() => setMode('all')}>全部</button>
          </div>
        </div>
        <div className="f">
          <span className="lb">新しい食材</span>
          <div className="radio">
            <button className={newFood ? 'on' : ''} onClick={() => setNewFood(true)}>取り入れる</button>
            <button className={!newFood ? 'on' : ''} onClick={() => setNewFood(false)}>入れない</button>
          </div>
        </div>
        <div className="f">
          <label className="lb" htmlFor="ainote">補足（任意）</label>
          <input id="ainote" className="in" value={note} placeholder="例：人参のストックを早めに使い切りたい" onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="muted">離乳期：{phase}（設定タブで変更できます）</div>
      </div>

      <textarea ref={ta} className="ai-text" readOnly value={text} />
      <div className="muted">{text.length.toLocaleString()} 文字。食材・ストック・献立の情報だけで、名前や誕生日は含みません（貼り付け先の AI サービスに送られます）。</div>
      <div className="btnrow">
        <button className="btn btn-sec" onClick={onClose}>閉じる</button>
        {'share' in navigator && <button className="btn btn-sec" onClick={share}>共有</button>}
        <button className="btn btn-pri" disabled={!text} onClick={copy}>コピー</button>
      </div>
    </Sheet>
  );
}
