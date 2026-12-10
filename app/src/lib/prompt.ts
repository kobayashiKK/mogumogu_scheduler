// 生成AIのチャットに貼って献立を考えてもらうための文章を作る（純粋関数）
import { addDays, labelMD } from './dates';
import {
  amountLabel, ingredientMap, isDraft, isTrue, mealsPerDay, plannedUntil, stockIngredients, stockMap,
} from './model';
import { newFoodRules, parseStages, periodicRules, stagesEnabled, WEEKDAY_KEYS, type DayRule } from './rules';
import type { AllData, Ingredient, Nutrition, Slot } from './types';
import { ALLERGEN_LABEL, NUTRITION_LABEL, SLOTS } from './types';

export type WeaningPhase = 'early' | 'middle' | 'late' | 'complete';

export const PHASES: { key: WeaningPhase; label: string }[] = [
  { key: 'early', label: '初期（5〜6か月・ゴックン期）' },
  { key: 'middle', label: '中期（7〜8か月・モグモグ期）' },
  { key: 'late', label: '後期（9〜11か月・カミカミ期）' },
  { key: 'complete', label: '完了期（12〜18か月・パクパク期）' },
];

interface Target { grain: string; veg_fruit: string; protein: string }

export const DEFAULT_TARGETS: Record<WeaningPhase, Target> = {
  early: { grain: 'つぶしがゆ 小さじ1から', veg_fruit: 'すりつぶし 小さじ1から', protein: '豆腐・白身魚・卵黄 小さじ1から' },
  middle: { grain: '全がゆ 50〜80g', veg_fruit: '20〜30g', protein: '魚10〜15g / 肉10〜15g / 豆腐30〜40g / 卵黄1〜全卵1/3 / 乳製品50〜70g' },
  late: { grain: '全がゆ90g〜軟飯80g', veg_fruit: '30〜40g', protein: '魚15g / 肉15g / 豆腐45g / 全卵1/2 / 乳製品80g' },
  complete: { grain: '軟飯90g〜ご飯80g', veg_fruit: '40〜50g', protein: '魚15〜20g / 肉15〜20g / 豆腐50〜55g / 全卵1/2〜2/3 / 乳製品100g' },
};

export function weaningPhase(data: AllData): WeaningPhase {
  const v = data.settings.find((s) => s.key === 'weaning_phase')?.value as WeaningPhase | undefined;
  return v && PHASES.some((p) => p.key === v) ? v : 'middle';
}

function weaningTarget(data: AllData, phase: WeaningPhase): Target {
  try {
    const t = JSON.parse(data.settings.find((s) => s.key === 'weaning_targets')?.value || '{}');
    if (t?.[phase]?.grain) return t[phase];
  } catch { /* 既定値を使う */ }
  return DEFAULT_TARGETS[phase];
}

export interface PromptOptions {
  start: string;
  days: number;
  /** empty=空いている枠だけ考える / all=期間の献立を全部考える */
  mode: 'empty' | 'all';
  /** 新しい食材（未食）を入れてよいか */
  newFood: boolean;
  note?: string;
}

const SLOT_LABEL = Object.fromEntries(SLOTS.map((s) => [s.key, s.label])) as Record<Slot, string>;
const NUT_ORDER: Nutrition[] = ['carb', 'protein', 'vitamin'];
const DAY_RULE: Record<DayRule, string> = { any: '可', low_only: 'リスク低の食材（野菜・果物・いも類）のみ', none: '不可' };
const RISK: Record<string, string> = { low: 'リスク低', mid: 'リスク中', high: 'リスク高' };

function slotNames(slots: string): string {
  const s = slots.split(',').map((x) => SLOT_LABEL[x.trim() as Slot]).filter(Boolean);
  return s.length ? s.join('・') : '指定なし';
}

function ingLabel(i: Ingredient, withStage: boolean): string {
  const stages = withStage ? parseStages(i.stages) : [];
  const stage = stages.length ? `［今の段階：${stages[Math.min(Number(i.stage_index) || 0, stages.length - 1)]}］` : '';
  return `${i.name}${i.status === 'watching' ? '（様子見中）' : ''}${stage}`;
}

/** 期間の食事回数を「12/8（火）〜12/10（木）：2回食」の形にまとめる */
function mealCountLines(data: AllData, start: string, days: number): string[] {
  const out: string[] = [];
  let from = start;
  let n = mealsPerDay(data, start);
  for (let k = 1; k <= days; k++) {
    const d = addDays(start, k);
    const c = k < days ? mealsPerDay(data, d) : -1;
    if (c !== n) {
      const to = addDays(start, k - 1);
      out.push(`- ${labelMD(from)}${to !== from ? `〜${labelMD(to)}` : ''}：1日${n}回食`);
      from = d;
      n = c;
    }
  }
  return out;
}

export function buildPrompt(data: AllData, o: PromptOptions): string {
  const ings = ingredientMap(data);
  const stocks = stockMap(data);
  const end = addDays(o.start, o.days - 1);
  const phase = weaningPhase(data);
  const target = weaningTarget(data, phase);
  const L: string[] = [];
  const isNewIng = (i: Ingredient) => i.status === 'untried' || !i.status;

  // 依頼
  L.push('あなたは離乳食の献立づくりを手伝うアシスタントです。以下の情報をもとに、赤ちゃんの離乳食の献立を考えてください。');
  L.push('');
  L.push('## 依頼');
  L.push(`- 期間：${labelMD(o.start)}〜${labelMD(end)}（${o.days}日分）`);
  L.push(...mealCountLines(data, o.start, o.days));
  L.push('- 1回の食事の枠：主食・主菜・副菜・デザート（デザートはなくてもよい）');
  L.push(o.mode === 'empty'
    ? '- 「すでに入っている予定」はそのまま残し、空いている枠だけを考えてください。'
    : '- 期間の献立をすべて考えてください（今の予定は参考程度で、置き換えてかまいません）。');
  L.push(o.newFood
    ? '- 新しい食材（まだ食べたことのない食材）も、下のルールに沿って取り入れてください。'
    : '- 今回は新しい食材は使わず、食べたことのある食材だけで考えてください。');
  if (o.note?.trim()) L.push(`- 補足：${o.note.trim()}`);

  // 離乳期
  L.push('');
  L.push('## 今の離乳期');
  L.push(`- ${PHASES.find((p) => p.key === phase)!.label}`);
  L.push(`- 1回あたりの目安量：穀類 ${target.grain} / 野菜・果物 ${target.veg_fruit} / たんぱく質 ${target.protein}`);

  // ストック
  const remainAt = o.mode === 'empty' ? end : addDays(o.start, -1);
  const active = data.stocks.filter((s) => isTrue(s.active) || s.active === '');
  const rows = active.map((s) => ({ s, remain: (Number(s.quantity) || 0) - plannedUntil(data, s.id, remainAt) }));
  const usable = rows
    .filter((r) => r.remain > 0 && !isDraft(r.s))
    .filter((r) => o.newFood || !stockIngredients(r.s, ings).some(isNewIng))
    .sort((a, b) => (a.s.made_date || '9999').localeCompare(b.s.made_date || '9999'));
  L.push('');
  L.push('## 使えるストック（冷凍・作り置き。作成日が古いものから優先して使ってください）');
  L.push('ストック名｜食材｜使える枠｜1個の量｜残り｜作成日');
  for (const { s, remain } of usable) {
    const list = stockIngredients(s, ings);
    const nn = list.filter(isNewIng).map((i) => i.name);
    L.push([
      `${s.name}${nn.length ? `【新食材：${nn.join('・')}】` : ''}`,
      list.map((i) => i.name).join('・') || '-',
      slotNames(s.slots),
      amountLabel(s, 1),
      `${remain}個`,
      s.made_date || '-',
    ].join('｜'));
  }
  if (usable.length === 0) L.push('（なし）');
  L.push('※ 1回の食事で同じストックを2個以上使ってもかまいません（目安量に合わせて）。残りの数を超えて使う場合は、新しく作るものとして扱ってください。');

  const toMake = rows.filter((r) => r.remain <= 0 || isDraft(r.s));
  if (toMake.length) {
    L.push('');
    L.push('## 作る予定のストック（今は在庫なし。使う場合は新しく作る必要があります）');
    for (const { s } of toMake) {
      const list = stockIngredients(s, ings);
      L.push(`- ${s.name}${list.length ? `（${list.map((i) => i.name).join('・')}）` : ''}`);
    }
  }

  // 食材
  const known = data.ingredients.filter((i) => i.status === 'tried' || i.status === 'watching');
  const stg = stagesEnabled(data);
  L.push('');
  L.push('## 食べたことのある食材');
  for (const n of NUT_ORDER) {
    const list = known.filter((i) => i.nutrition === n);
    if (list.length) L.push(`- ${NUTRITION_LABEL[n]}：${list.map((i) => ingLabel(i, stg)).join('、')}`);
  }
  const other = known.filter((i) => !i.nutrition);
  if (other.length) L.push(`- その他：${other.map((i) => ingLabel(i, stg)).join('、')}`);
  L.push('※［今の段階］がある食材は、その段階の量・形で使ってください。');

  if (o.newFood) {
    const untried = data.ingredients.filter(isNewIng);
    L.push('');
    L.push('## まだ食べていない食材（新しく試す候補）');
    if (untried.length === 0) L.push('（なし）');
    for (const i of untried) {
      const tags = [RISK[i.risk], ALLERGEN_LABEL[i.allergen] ? `アレルゲン：${ALLERGEN_LABEL[i.allergen]}` : '', i.nutrition ? NUTRITION_LABEL[i.nutrition] : '']
        .filter(Boolean).join('・');
      L.push(`- ${i.name}${tags ? `（${tags}）` : ''}`);
    }
  }

  const ng = data.ingredients.filter((i) => i.status === 'ng');
  const dislike = data.ingredients.filter((i) => i.preference === 'dislike' && i.status !== 'ng');
  const like = data.ingredients.filter((i) => i.preference === 'like' && i.status !== 'ng');
  if (ng.length || dislike.length || like.length) {
    L.push('');
    L.push('## 好み・使えない食材');
    if (ng.length) L.push(`- 使わない（NG）：${ng.map((i) => i.name).join('、')}`);
    if (dislike.length) L.push(`- 苦手（入れるなら1日1回まで、好きなものと組み合わせて）：${dislike.map((i) => i.name).join('、')}`);
    if (like.length) L.push(`- 好き：${like.map((i) => i.name).join('、')}`);
  }

  // ルール
  L.push('');
  L.push('## 守ってほしいルール');
  L.push('- 1回の食事で「炭水化物」「たんぱく質」「ビタミン・ミネラル」の3つをそろえる。');
  L.push('- 同じ食材を1日のうち別の回に重ねて入れない（主食は除く）。');
  L.push('- 鉄分の多い食材（赤身魚・レバー・ほうれん草・卵黄など）を1日1回は入れる。');
  const solo = data.ingredients.filter((i) => isTrue(i.solo_ng));
  if (solo.length) L.push(`- 単体では出さない食材（ほかの食材と組み合わせる）：${solo.map((i) => i.name).join('、')}`);
  if (o.newFood) {
    const r = newFoodRules(data);
    const names = { sun: '日', mon: '月', tue: '火', wed: '水', thu: '木', fri: '金', sat: '土' };
    L.push(`- 新しい食材は1日${r.max_per_day}品まで。${r.meal_no ? `${r.meal_no}回目の食事に入れる（様子を見られるように）。` : ''}`);
    L.push(`- 曜日ごとの新しい食材：${WEEKDAY_KEYS.map((k) => `${names[k]}=${DAY_RULE[r.by_weekday[k]]}`).join('、')}`);
    L.push('- 新しい食材は小さじ1から始める。');
  }
  const periodic = periodicRules(data).filter((p) => p.enabled && p.per_week > 0);
  if (periodic.length) {
    L.push('- 定期的に食べさせたい食材（アレルギー予防のため続けて食べさせる）：');
    for (const p of periodic) {
      const slots = p.slots.map((s) => SLOT_LABEL[s]).join('・');
      const meals = p.meals.length ? `、${p.meals.join('・')}回目` : '';
      L.push(`  - ${p.label}：週${p.per_week}回、${p.min_gap}〜${p.max_gap}日おき（${slots}${meals}）${p.rotate ? '、種類をローテーション' : ''}`);
    }
  }

  // 今の予定
  const inPeriod = data.menus
    .filter((m) => m.date >= o.start && m.date <= end && m.eaten === 'planned')
    .sort((a, b) => a.date.localeCompare(b.date) || a.meal_no.localeCompare(b.meal_no)
      || SLOTS.findIndex((s) => s.key === a.slot) - SLOTS.findIndex((s) => s.key === b.slot));
  L.push('');
  L.push(o.mode === 'empty' ? '## すでに入っている予定（変更しないでください）' : '## 今の予定（参考）');
  if (inPeriod.length === 0) L.push('（なし）');
  for (const m of inPeriod) {
    const s = stocks.get(m.stock_id);
    const qty = Number(m.qty) > 1 ? ` ×${m.qty}` : '';
    L.push(`- ${labelMD(m.date)} ${m.meal_no}回目 ${SLOT_LABEL[m.slot]}：${s?.name ?? '（不明）'}${qty}`);
  }
  // 直前の数日（同じ食材が続かないように）
  const recent = data.menus
    .filter((m) => m.date >= addDays(o.start, -3) && m.date < o.start)
    .sort((a, b) => a.date.localeCompare(b.date) || a.meal_no.localeCompare(b.meal_no));
  if (recent.length) {
    L.push('');
    L.push('## 直前3日の献立（参考）');
    const byDay = new Map<string, string[]>();
    for (const m of recent) {
      const s = stocks.get(m.stock_id);
      if (!byDay.has(m.date)) byDay.set(m.date, []);
      byDay.get(m.date)!.push(s?.name ?? '（不明）');
    }
    for (const [d, names] of byDay) L.push(`- ${labelMD(d)}：${names.join('、')}`);
  }

  // 答え方
  L.push('');
  L.push('## 答え方');
  L.push('- 次の表の形で答えてください（予定が入っている枠も含めて、期間のすべての回を書く）。');
  L.push('  日付｜回｜主食｜主菜｜副菜｜デザート');
  L.push(`  例：${labelMD(o.start)}｜1回目｜（ストック名）｜…｜…｜…`);
  L.push('- ストックを使うときは、上のリストのストック名をそのまま書く。2個使うときは「×2」を付ける。');
  L.push('- 新しく作る必要があるものは、名前の前に「★」を付け、表のあとに「作るものリスト」（名前・食材・必要な個数）をまとめる。');
  if (o.newFood) L.push('- 新しい食材を入れた日は、どの食材かを表のあとに書く。');
  L.push('- 最後に、献立のポイントを3行以内で書く。');

  return L.join('\n');
}
