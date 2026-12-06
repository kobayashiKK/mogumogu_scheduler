import { useState } from 'react';
import { store } from '../lib/store';
import { resetDemo } from '../lib/demo';

export function Setup() {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [user, setUser] = useState('パパ');
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userName = user === 'その他' ? custom.trim() : user;

  async function start(demo = false) {
    setError(null);
    if (!demo) {
      if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url.trim())) {
        setError('URL は https://script.google.com/… /exec の形で入力してください');
        return;
      }
      if (!token.trim()) {
        setError('合言葉を入力してください');
        return;
      }
    }
    if (!userName) {
      setError('名前を入力してください');
      return;
    }
    setBusy(true);
    try {
      if (demo) resetDemo();
      await store.connect(demo ? { url: 'demo', token: '', user: userName } : { url: url.trim(), token: token.trim(), user: userName });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="app">
      <div className="content form" style={{ paddingTop: 48 }}>
        <div className="center" style={{ fontSize: 24, fontWeight: 'bold', color: '#ff7a33' }}>もぐもぐスケジューラー</div>
        <div className="center muted" style={{ margin: '6px 0 28px' }}>離乳食の献立づくりをサポート</div>

        <div className="f">
          <label className="lb" htmlFor="url">Apps Script のウェブアプリ URL</label>
          <input id="url" className="in" value={url} onChange={(e) => setUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/…/exec" autoCapitalize="off" autoCorrect="off" />
        </div>
        <div className="f">
          <label className="lb" htmlFor="token">合言葉</label>
          <input id="token" className="in" type="password" value={token} onChange={(e) => setToken(e.target.value)} autoCapitalize="off" />
        </div>
        <div className="f">
          <label className="lb">あなたの名前（更新者として記録）</label>
          <div className="radio">
            {['パパ', 'ママ', 'その他'].map((n) => (
              <button type="button" key={n} className={user === n ? 'on' : ''} onClick={() => setUser(n)}>{n}</button>
            ))}
          </div>
          {user === 'その他' && (
            <input className="in" style={{ marginTop: 6 }} value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="名前" />
          )}
        </div>

        <div className="alerts">
          {error && <div className="a-err">{error}</div>}
          <div className="a-info">URL と合言葉はこの端末にだけ保存されます</div>
        </div>
        <div className="btnrow">
          <button className="btn btn-pri" disabled={busy} onClick={() => start(false)}>
            {busy ? '接続中…' : '接続テストして始める'}
          </button>
        </div>
        <div className="btnrow">
          <button className="btn btn-sec" disabled={busy} onClick={() => start(true)}>
            デモモードで試す（端末内のサンプルデータ）
          </button>
        </div>
      </div>
    </div>
  );
}
