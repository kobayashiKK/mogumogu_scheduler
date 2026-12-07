import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Sheet } from '../components/ui';
import { diffDays, today } from '../lib/dates';
import { buildReport, earliestDate, type Report, type ReportFood } from '../lib/report';
import { store, useStore } from '../lib/store';
import type { Menu, Nutrition } from '../lib/types';
import { NUTRITION_LABEL } from '../lib/types';

interface Parts { cover: boolean; timeline: boolean; list: boolean; calendar: boolean }
interface Opts { from: string; to: string; title: string; sub: string; parts: Parts }

const PART_LABEL: [keyof Parts, string][] = [
  ['cover', '表紙'], ['timeline', 'はじめて年表'], ['list', 'たべもの一覧'], ['calendar', '月ごとのカレンダー'],
];

/** 設定画面から開く「食べたもののきろく（PDF）」の条件シート */
export function ReportSheet({ onClose }: { onClose: () => void }) {
  const data = useStore((s) => s.data);
  const t = today();
  const first = earliestDate(data, t);
  const [all, setAll] = useState(true);
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(t);
  const [title, setTitle] = useState('たべものずかん');
  const [sub, setSub] = useState('');
  const [parts, setParts] = useState<Parts>({ cover: true, timeline: true, list: true, calendar: false });
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<{ opts: Opts; menus: Menu[] } | null>(null);

  const range = all ? { from: first, to: t } : { from, to };
  const ok = range.from && range.to && range.from <= range.to && Object.values(parts).some(Boolean);

  async function make() {
    setBusy(true);
    try {
      const menus = await store.fetchMenus(range.from, range.to);
      setView({ opts: { ...range, title: title.trim() || 'たべものずかん', sub: sub.trim(), parts }, menus });
    } catch (e) {
      store.toast(`献立を読み込めませんでした：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  }

  if (view) return <ReportView opts={view.opts} menus={view.menus} onClose={() => setView(null)} />;

  return (
    <Sheet onClose={onClose}>
      <h2>食べたもののきろく（PDF）</h2>
      <p className="muted" style={{ marginBottom: 10 }}>食べた食材を「たべものずかん」にまとめます。印刷の画面から PDF に保存できます。</p>
      <div className="form">
        <div className="f">
          <span className="lb">期間</span>
          <div className="radio">
            <button className={all ? 'on' : ''} onClick={() => setAll(true)}>全部</button>
            <button className={!all ? 'on' : ''} onClick={() => setAll(false)}>期間を指定</button>
          </div>
          {!all && (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: 8 }}>
              <input className="in" type="date" aria-label="開始日" value={from} onChange={(e) => setFrom(e.target.value)} />
              <span>〜</span>
              <input className="in" type="date" aria-label="終了日" value={to} onChange={(e) => setTo(e.target.value)} />
            </div>
          )}
        </div>
        <div className="f">
          <span className="lb">入れる内容</span>
          <div className="radio">
            {PART_LABEL.map(([k, label]) => (
              <button key={k} className={parts[k] ? 'on' : ''} onClick={() => setParts({ ...parts, [k]: !parts[k] })}>
                {parts[k] ? '✓ ' : ''}{label}
              </button>
            ))}
          </div>
          <p className="muted" style={{ marginTop: 4 }}>カレンダーは「食べた？」を記録した月だけ出ます</p>
        </div>
        <div className="f">
          <label className="lb" htmlFor="rptitle">表紙のタイトル</label>
          <input id="rptitle" className="in" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="f">
          <label className="lb" htmlFor="rpsub">ひとこと（任意）</label>
          <input id="rpsub" className="in" value={sub} placeholder="例：はじめての離乳食きろく" onChange={(e) => setSub(e.target.value)} />
          <p className="muted" style={{ marginTop: 4 }}>タイトルとひとことはこの PDF にだけ使い、どこにも保存しません</p>
        </div>
      </div>
      <div className="btnrow">
        <button className="btn btn-sec" onClick={onClose}>閉じる</button>
        <button className="btn btn-pri" disabled={!ok || busy} onClick={make}>{busy ? '読み込み中…' : 'プレビュー'}</button>
      </div>
    </Sheet>
  );
}

// ───────────────────────── 印刷用の画面 ─────────────────────────

const NUTS: Nutrition[] = ['carb', 'protein', 'vitamin'];
const PAGE_PX = 794; // A4 幅 210mm

function ReportView({ opts, menus, onClose }: { opts: Opts; menus: Menu[]; onClose: () => void }) {
  const data = useStore((s) => s.data);
  const r = useMemo(() => buildReport(data, menus, opts.from, opts.to), [data, menus, opts.from, opts.to]);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    const fit = () => setZoom(Math.min(1, (window.innerWidth - 20) / PAGE_PX));
    fit();
    window.addEventListener('resize', fit);
    const prevTitle = document.title;
    document.title = `${opts.title}_${opts.to}`; // PDF のファイル名になる
    document.body.classList.add('rp-open');
    return () => {
      window.removeEventListener('resize', fit);
      document.title = prevTitle;
      document.body.classList.remove('rp-open');
    };
  }, [opts.title, opts.to]);

  return createPortal(
    <div className="rp-root">
      <div className="rp-bar">
        <button className="btn btn-sec" onClick={onClose}>← 戻る</button>
        <button className="btn btn-pri" onClick={() => window.print()}>PDF に保存</button>
      </div>
      <p className="rp-hint">「PDF に保存」で印刷の画面が開きます。iPhone は右上の共有ボタン →「ファイルに保存」、パソコンは送信先を「PDF に保存」にしてください。</p>
      <div className="rp-pages" style={{ zoom }}>
        {r.foods.length === 0 && <section className="rp-page"><p>この期間に食べた食材はまだありません。</p></section>}
        {r.foods.length > 0 && (
          <>
            {opts.parts.cover && <Cover r={r} opts={opts} />}
            {opts.parts.timeline && <Timeline r={r} />}
            {opts.parts.list && <FoodList r={r} />}
            {opts.parts.calendar && <Calendar r={r} />}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

const slash = (d: string) => d.replace(/-0?/g, '/');
const md = (d: string, year: string) => {
  const [y, m, dd] = d.split('-').map(Number);
  return String(y) === year ? `${m}/${dd}` : `${y}/${m}/${dd}`;
};

function Cover({ r, opts }: { r: Report; opts: Opts }) {
  const days = diffDays(r.from, r.to) + 1;
  const counts = NUTS.map((n) => r.byNut[n].length);
  return (
    <section className="rp-page rp-cover">
      <div className="rp-confetti" aria-hidden>
        {Array.from({ length: 14 }, (_, i) => <i key={i} className={`c${i % 3}`} style={{ left: `${(i * 37) % 96}%`, top: `${(i * 53) % 9 + (i % 2 ? 88 : 2)}%` }} />)}
      </div>
      <h1>{opts.title}</h1>
      {opts.sub && <p className="rp-sub">{opts.sub}</p>}
      <p className="rp-range">{slash(r.from)} 〜 {slash(r.to)}（{days}日間）</p>
      <div className="rp-bowl" aria-hidden><span className="steam s1" /><span className="steam s2" /><span className="steam s3" /><div className="rice" /><div className="cup" /></div>
      <div className="rp-big">{r.foods.length}</div>
      <p className="rp-big-u">しゅるいの たべものを たべたよ</p>
      <div className="rp-bar3">
        {NUTS.map((n, i) => counts[i] > 0 && <div key={n} className={`n-${n}`} style={{ flex: counts[i] }} />)}
      </div>
      <p className="rp-legend">
        {NUTS.map((n, i) => <span key={n}><i className={`n-${n}`} />{NUTRITION_LABEL[n]} {counts[i]}</span>)}
      </p>
      <div className="rp-stats">
        <div><b>{r.allergens.length}</b>アレルゲン<br />クリア</div>
        {r.meals > 0 && <div><b>{r.meals}</b>回の<br />ごはん</div>}
        <div><b>{r.likes}</b>だいすきな<br />たべもの</div>
      </div>
      {r.allergens.length > 0 && <p className="rp-alg">{r.allergens.join('・')}</p>}
      <p className="rp-foot">もぐもぐスケジューラー</p>
    </section>
  );
}

function Pill({ f }: { f: ReportFood }) {
  return <span className={`rp-pill n-${f.nutrition || 'other'}`}>{f.name}</span>;
}

function Timeline({ r }: { r: Report }) {
  return (
    <section className="rp-page">
      <h2 className="rp-h">はじめての たべもの</h2>
      <p className="rp-range">はじめて食べた月ごとのきろく</p>
      <div className="rp-tl">
        {r.months.map((m, i) => (
          <div className="rp-mo" key={m.key}>
            <div className="rp-ml">
              {(i === 0 || m.key.endsWith('-01')) && <em>{m.key.slice(0, 4)}年</em>}
              {Number(m.key.slice(5))}月<small>{m.foods.length}品</small>
            </div>
            <div className="rp-mc">
              <div className="rp-pills">{m.foods.map((f) => <Pill key={f.id} f={f} />)}{m.foods.length === 0 && <span className="rp-none">－</span>}</div>
              {m.events.map((e) => <div className="rp-ev" key={e}>★ {e}</div>)}
            </div>
          </div>
        ))}
        {r.undated.length > 0 && (
          <div className="rp-mo">
            <div className="rp-ml">日付なし<small>{r.undated.length}品</small></div>
            <div className="rp-mc"><div className="rp-pills">{r.undated.map((f) => <Pill key={f.id} f={f} />)}</div></div>
          </div>
        )}
      </div>
    </section>
  );
}

function FoodList({ r }: { r: Report }) {
  const year = r.to.slice(0, 4);
  const groups: [Nutrition | 'other', string][] = [...NUTS.map((n) => [n, NUTRITION_LABEL[n]] as [Nutrition, string]), ['other', 'そのほか']];
  return (
    <section className="rp-page">
      <h2 className="rp-h">たべたもの いちらん</h2>
      {groups.filter(([k]) => r.byNut[k].length > 0).map(([k, label]) => (
        <div key={k} className="rp-group">
          <h3><i className={`n-${k}`} />{label}<small>{r.byNut[k].length}品</small></h3>
          <div className="rp-grid">
            {r.byNut[k].map((f) => (
              <div key={f.id} className={`rp-card n-${k}`}>
                {f.ng ? <span className="tag ng">反応あり</span> : f.like ? <span className="tag lk">好き</span> : f.dislike ? <span className="tag dk">苦手</span> : null}
                <div className="nm">{f.name}</div>
                <div className="dt">{f.first ? `はじめて ${md(f.first, year)}` : ' '}{f.allergen && <span className="alg">{f.allergen}</span>}</div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

function Calendar({ r }: { r: Report }) {
  return (
    <>
      {r.calendar.map((m) => (
        <section className="rp-page" key={m.key}>
          <h2 className="rp-h">{m.label}</h2>
          <p className="rp-range">新しく食べたもの {m.newCount}品{m.mealsPerDay ? ` ・ ${m.mealsPerDay}回食` : ''}</p>
          <div className="rp-cal">
            {'月火水木金土日'.split('').map((w) => <div key={w} className="wd">{w}</div>)}
            {Array.from({ length: m.lead }, (_, i) => <div key={`e${i}`} className="cd e" />)}
            {m.days.map((d) => (
              <div key={d.date} className="cd">
                <span className="dn">{Number(d.date.slice(8))}</span>
                <div className="dots">{d.dots.map((n, i) => <i key={i} className={`n-${n}`} />)}</div>
                {d.news.length > 0 && <b className="nw">NEW {d.news.join('・')}</b>}
              </div>
            ))}
          </div>
          <div className="rp-days">
            {m.days.filter((d) => d.meals.length > 0).map((d) => (
              <div className="rp-day" key={d.date}>
                <b>{Number(d.date.slice(5, 7))}/{Number(d.date.slice(8))}</b>
                <span>
                  {d.meals.map((ml) => <span key={ml.no} className="ml">{d.meals.length > 1 ? `${ml.no}回目：` : ''}{ml.items.join('・')}</span>)}
                  {d.news.length > 0 && <span className="nwt">NEW {d.news.join('・')}</span>}
                </span>
              </div>
            ))}
          </div>
        </section>
      ))}
      {r.calendar.length === 0 && (
        <section className="rp-page"><h2 className="rp-h">カレンダー</h2><p className="rp-range">この期間は「食べた？」の記録がありません</p></section>
      )}
    </>
  );
}
