import { useEffect, useRef, useState } from 'react';
import { Dialog, Sheet } from './components/ui';
import { describePending, SHEET_JA } from './lib/pending';
import { today } from './lib/dates';
import { useNav, type Tab } from './lib/nav';
import { store, useStore } from './lib/store';
import type { UndoPlan } from './lib/undo';
import { IngredientForm, IngredientList } from './screens/Ingredients';
import { MenuDay } from './screens/MenuDay';
import { MenuWeek } from './screens/MenuWeek';
import { Settings } from './screens/Settings';
import { Setup } from './screens/Setup';
import { StockForm, StockList } from './screens/Stocks';

let lastLoad = Date.now();

const TABS: { key: Tab; label: string; icon: string }[] = [
  { key: 'menu', label: '献立', icon: '🍚' },
  { key: 'stocks', label: 'ストック', icon: '🧊' },
  { key: 'ingredients', label: '食材', icon: '🥕' },
  { key: 'settings', label: '設定', icon: '⚙️' },
];

export function App() {
  const conn = useStore((s) => s.conn);
  const loaded = useStore((s) => s.loaded);
  useEffect(() => {
    // 起動時に最新を取得（未保存の変更は残す）
    if (conn) void store.reload(false);
  }, [conn]);
  if (!conn) return <Setup />;
  if (!loaded) return <Loading />;
  return <Main />;
}

function Loading() {
  const error = useStore((s) => s.error);
  return (
    <div className="app">
      <div className="loading">
        {error ? (
          <>
            <div className="alerts"><div className="a-err">{error}</div></div>
            <div className="btnrow" style={{ padding: 16 }}>
              <button className="btn btn-pri" onClick={() => store.reload(false)}>再読み込み</button>
              <button className="btn btn-sec" onClick={() => store.disconnect()}>接続をやり直す</button>
            </div>
          </>
        ) : (
          '読み込み中…'
        )}
      </div>
    </div>
  );
}

function Main() {
  const nav = useNav();
  const [date, setDate] = useState(today());
  const pending = useStore((s) => s.pending);
  const saving = useStore((s) => s.saving);
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const conflicts = useStore((s) => s.conflicts);
  const stockCheck = useStore((s) => s.stockCheck);
  const toast = useStore((s) => s.toast);
  const conn = useStore((s) => s.conn);
  const pendingCount = Object.keys(pending).length;
  const data = useStore((s) => s.data);
  const [showPending, setShowPending] = useState(false);
  const origin = useStore((s) => s.origin);
  const undoToast = useStore((s) => s.undoToast);
  // 取り消しの確認（一緒に戻すものがあるとき・すべて取り消すとき）
  const [confirmUndo, setConfirmUndo] = useState<{ plan: UndoPlan; title: string; all: boolean } | null>(null);
  const undoOne = (key: string, text: string) => {
    const plan = store.previewUndo(key);
    if (plan.effects.length) setConfirmUndo({ plan, title: text, all: false });
    else store.applyUndo(plan, '1件を取り消しました');
  };
  const swipeY = useRef<number | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (Object.keys(store.getState().pending).length) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ホーム画面のアプリは閉じても裏で残るので、前面に戻ったときに最新を読み込む（未保存の変更があるときはしない）
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState !== 'visible') return;
      const st = store.getState();
      if (!st.conn || st.loading || st.saving || Object.keys(st.pending).length) return;
      if (Date.now() - lastLoad < 60_000) return;
      lastLoad = Date.now();
      void store.reload(false, date);
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [date]);

  async function refresh() {
    const n = Object.keys(store.getState().pending).length;
    if (n && !window.confirm(`未保存の変更が${n}件あります。\n最新を読み込んで、その上に自分の変更を残します。\n（在庫の数は両方の増減を反映します。ほかは、同じ項目をほかの人も直していたら自分の変更が優先されます）`)) return;
    lastLoad = Date.now();
    await store.reload(false, date);
    if (!store.getState().error && !store.getState().stockCheck) store.toast('最新の内容にしました');
  }

  const tab = nav.tab === 'week' ? 'menu' : nav.tab;
  let title = 'もぐもぐ献立';
  let body;
  let right = null;
  if (nav.tab === 'menu') {
    body = <MenuDay date={date} setDate={setDate} />;
    right = <button className="btn-s" onClick={() => nav.go({ tab: 'week' })}>週一覧</button>;
  } else if (nav.tab === 'week') {
    title = '週一覧';
    body = <MenuWeek date={date} setDate={setDate} openDay={(d) => { setDate(d); nav.go({ tab: 'menu' }); }} />;
    right = <button className="btn-s" onClick={() => nav.go({ tab: 'menu' })}>1日表示</button>;
  } else if (nav.tab === 'stocks') {
    if (nav.edit) {
      title = nav.edit === 'new' ? 'ストック登録' : 'ストック編集';
      body = <StockForm key={nav.edit} id={nav.edit} name={nav.name} />;
    } else {
      title = 'ストック';
      body = <StockList />;
      right = <button className="btn-s" onClick={() => nav.go({ tab: 'stocks', edit: 'new' })}>＋登録</button>;
    }
  } else if (nav.tab === 'ingredients') {
    if (nav.edit) {
      title = nav.edit === 'new' ? '食材登録' : '食材編集';
      body = <IngredientForm key={nav.edit} id={nav.edit} />;
    } else {
      title = '食材';
      body = <IngredientList />;
      right = <button className="btn-s" onClick={() => nav.go({ tab: 'ingredients', edit: 'new' })}>＋追加</button>;
    }
  } else {
    title = '設定';
    body = <Settings />;
  }

  return (
    <div className="app">
      <div className="appbar">
        <h1>{title}{conn?.url === 'demo' && <span style={{ fontSize: 11, marginLeft: 6 }}>デモ</span>}</h1>
        {!nav.edit && (
          <button className="btn-s" aria-label="最新を読み込む" disabled={loading || saving} onClick={() => void refresh()}>
            {loading ? '更新中…' : '↻ 更新'}
          </button>
        )}
        {nav.edit && loading && <span style={{ fontSize: 11 }}>更新中…</span>}
        {right}
      </div>
      {error && (
        <div className="alerts" style={{ padding: '0 12px' }}>
          <div className="a-err" onClick={() => store.clearError()}>{error}（タップで閉じる）</div>
        </div>
      )}
      {body}

      {!nav.edit && pendingCount > 0 && (
        <div className="fab">
          <button className="fab-handle" aria-label="保存する内容を見る" onClick={() => setShowPending(true)}>︿ 明細</button>
          <button
            className="btn btn-pri" style={{ flex: 1 }} disabled={saving || pendingCount === 0}
            onTouchStart={(e) => { swipeY.current = e.touches[0].clientY; swiped.current = false; }}
            onTouchEnd={(e) => {
              const y0 = swipeY.current;
              swipeY.current = null;
              // 上にスワイプしたら明細を出す（保存はしない）
              if (y0 != null && y0 - e.changedTouches[0].clientY > 30) {
                swiped.current = true;
                setShowPending(true);
              }
            }}
            onClick={() => {
              // スワイプの直後に来るクリックでは保存しない
              if (swiped.current) { swiped.current = false; return; }
              void store.save();
            }}
          >
            {saving ? '保存中…' : <>スプレッドシートに保存<span className="badge">{pendingCount}</span></>}
          </button>
        </div>
      )}

      {showPending && pendingCount > 0 && (
        <Sheet onClose={() => setShowPending(false)}>
          <h2>保存する内容（{pendingCount}件）</h2>
          <div className="pending-list">
            {describePending(pending, data, origin).map((l, i, arr) => (
              <div key={l.key}>
                {(i === 0 || arr[i - 1].sheet !== l.sheet) && <div className="sec">{SHEET_JA[l.sheet]}</div>}
                <div className="pl">
                  <span className={`op op-${l.op}`}>{l.op}</span>
                  <span className="pl-t">{l.text}{l.detail && <small>{l.detail}</small>}</span>
                  <button className="undo-btn" onClick={() => undoOne(l.key, l.text)}>↺ 取り消す</button>
                </div>
              </div>
            ))}
          </div>
          <button
            className="undo-all"
            onClick={() => setConfirmUndo({ plan: store.previewUndoAll(), title: '', all: true })}
          >すべて取り消す</button>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setShowPending(false)}>閉じる</button>
            <button className="btn btn-pri" disabled={saving} onClick={() => { setShowPending(false); void store.save(); }}>保存する</button>
          </div>
        </Sheet>
      )}

      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => nav.go({ tab: t.key })}>
            <i>{t.icon}</i>{t.label}
          </button>
        ))}
      </nav>

      {stockCheck && (
        <Dialog>
          <h2>在庫がほかで変わっています</h2>
          <p style={{ fontSize: 13 }}>変更を始めたあとに、スプレッドシートの在庫数が変わりました。</p>
          <div style={{ maxHeight: '45dvh', overflowY: 'auto' }}>
            {stockCheck.result.diffs.map((d) => (
              <div className="auto" key={d.id} style={{ marginTop: 8 }}>
                <b>{d.name}</b>
                <div>シート：{d.before}個 → {d.sheet}個（{d.by ? `${d.by}さんが更新` : 'シートで直接変更'}）</div>
                <div>あなたの変更：{d.mine === 0 ? '個数はそのまま' : `${Math.abs(d.mine)}個${d.mine > 0 ? '増やす' : '減らす'}`}</div>
                {d.duplicated && <div>※ 同じ回の「食べた」が記録済みなので、その分は二重に減らしません</div>}
                <div>両方を反映：<b>{d.result}個</b></div>
              </div>
            ))}
          </div>
          {stockCheck.result.others > 0 && (
            <p className="muted" style={{ marginTop: 8 }}>ほかに {stockCheck.result.others}件、同じデータが更新されています。あなたが変えた項目だけを最新の内容に反映します。</p>
          )}
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => store.dismissStockCheck()}>あとで</button>
            <button className="btn btn-pri" onClick={() => void store.acceptStockCheck()}>両方を反映{stockCheck.save ? 'して保存' : 'する'}</button>
          </div>
        </Dialog>
      )}
      {conflicts && (
        <Dialog>
          <h2>ほかの人が先に更新しています</h2>
          <p style={{ fontSize: 13 }}>
            {[...new Set(conflicts.map((c) => c.updated_by))].join('・')} さんが同じデータを更新しました（{conflicts.length}件）。
          </p>
          <div className="btnrow"><button className="btn btn-pri" onClick={() => void store.save(true)}>最新を読み込んで自分の変更を反映</button></div>
          <div className="btnrow"><button className="btn btn-danger" onClick={() => store.reload(true)}>自分の変更を捨てて最新にする</button></div>
          <div className="btnrow"><button className="btn btn-sec" onClick={() => store.dismissConflicts()}>あとで</button></div>
        </Dialog>
      )}
      {confirmUndo && (
        <Dialog over onClose={() => setConfirmUndo(null)}>
          {confirmUndo.all ? (
            <>
              <h2>すべて取り消しますか？</h2>
              <p style={{ fontSize: 13 }}>まだ保存していない <b>{pendingCount}件</b> の変更をすべて消して、スプレッドシートの内容に戻します。</p>
            </>
          ) : (
            <>
              <h2>取り消しますか？</h2>
              <p style={{ fontSize: 13 }}>「{confirmUndo.title}」を取り消します。一緒に変わった次の内容も元に戻します。</p>
              <div className="undo-effects">
                {confirmUndo.plan.effects.map((e) => <div key={e}>・{e}</div>)}
              </div>
            </>
          )}
          <p className="muted" style={{ fontSize: 12 }}>スプレッドシートはまだ変わっていません（この端末の中の変更だけを消します）。</p>
          <div className="btnrow">
            <button className="btn btn-sec" onClick={() => setConfirmUndo(null)}>やめる</button>
            <button
              className="btn btn-red"
              onClick={() => {
                store.applyUndo(confirmUndo.plan, confirmUndo.all ? 'すべて取り消しました' : `${1 + confirmUndo.plan.effects.length}件を取り消しました`);
                setConfirmUndo(null);
              }}
            >{confirmUndo.all ? 'すべて取り消す' : `${1 + confirmUndo.plan.effects.length}件を取り消す`}</button>
          </div>
        </Dialog>
      )}
      {undoToast && (
        <div className="toast toast-undo">
          <span>{undoToast.msg}</span>
          <button onClick={() => store.restoreUndo()}>元に戻す</button>
        </div>
      )}
      {toast && !undoToast && <div className="toast">{toast}</div>}
    </div>
  );
}
