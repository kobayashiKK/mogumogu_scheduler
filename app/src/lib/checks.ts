// 献立チェック（Phase 2）。日付ごとに警告・エラーの一覧を作る。
import { approvedMsgs } from './acks';
import { addDays, parseDate, today } from './dates';
import { ingredientMap, isTrue, mealsPerDay, plannedUntil, stockIngredients, stockMap, stockNutritions } from './model';
import { newFoodRules, parseStages, stagesEnabled, WEEKDAY_KEYS } from './rules';
import type { AllData, Ingredient, Menu, Nutrition, Stock } from './types';
import { NUTRITION_LABEL } from './types';

export type Level = 'err' | 'warn' | 'info';
export interface Alert {
  level: Level;
  code: string;
  msg: string;
  meal?: number;
}

export interface Ctx {
  data: AllData;
  ings: Map<string, Ingredient>;
  stocks: Map<string, Stock>;
}

export function makeCtx(data: AllData): Ctx {
  return { data, ings: ingredientMap(data), stocks: stockMap(data) };
}

const consumed = (m: Menu) => m.eaten === 'eaten' || m.eaten === 'partial';

export function menuIngredients(ctx: Ctx, m: Menu): Ingredient[] {
  const s = ctx.stocks.get(m.stock_id);
  return s ? stockIngredients(s, ctx.ings) : [];
}

/** その日に表示される（食事回数の範囲内の）献立 */
export function dayMenus(ctx: Ctx, date: string): Menu[] {
  const n = mealsPerDay(ctx.data, date);
  return ctx.data.menus
    .filter((m) => m.date === date && Number(m.meal_no) <= n)
    .sort((a, b) => Number(a.meal_no) - Number(b.meal_no));
}

/** 食材ごとに「新食材として食べる日」を求める */
export function newFoodDates(ctx: Ctx): Map<string, string> {
  const res = new Map<string, string>();
  // まだ食べていない食材は、献立に入っている最初の日
  const firstPlanned = new Map<string, string>();
  const eatenDates = new Map<string, string>();
  for (const m of ctx.data.menus) {
    if (m.eaten === 'skipped') continue;
    for (const i of menuIngredients(ctx, m)) {
      const cur = firstPlanned.get(i.id);
      if (!cur || m.date < cur) firstPlanned.set(i.id, m.date);
      if (consumed(m)) {
        const e = eatenDates.get(i.id);
        if (!e || m.date < e) eatenDates.set(i.id, m.date);
      }
    }
  }
  for (const i of ctx.data.ingredients) {
    if (i.first_date) res.set(i.id, i.first_date);
    else if (i.status === 'untried' || !i.status) {
      const d = eatenDates.get(i.id) ?? firstPlanned.get(i.id);
      if (d) res.set(i.id, d);
    }
  }
  return res;
}

/** その日の新食材（食材ID → 最初に出る回） */
export function newIngredientsOn(ctx: Ctx, date: string, nfd = newFoodDates(ctx)): Map<string, number> {
  const res = new Map<string, number>();
  for (const m of dayMenus(ctx, date)) {
    if (m.eaten === 'skipped') continue;
    for (const i of menuIngredients(ctx, m)) {
      if (nfd.get(i.id) === date && !res.has(i.id)) res.set(i.id, Number(m.meal_no));
    }
  }
  return res;
}

const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'];

/**
 * もう食べ終わった回か。昨日以前の回と、今日の「食べた」を記録した回までの回（それより前の回も含む）。
 * あとから食材を「苦手」にしても、こうした回には苦手の警告を新しく出さない。
 */
export function isPastMeal(ctx: Ctx, m: Menu, now = today()): boolean {
  if (m.date < now) return true;
  if (m.date > now) return false;
  const lastEaten = Math.max(0, ...dayMenus(ctx, now).filter(consumed).map((x) => Number(x.meal_no)));
  return Number(m.meal_no) <= lastEaten;
}

export function dayChecks(ctx: Ctx, date: string, nfd = newFoodDates(ctx)): Alert[] {
  const out: Alert[] = [];
  const menus = dayMenus(ctx, date).filter((m) => m.eaten !== 'skipped');
  if (menus.length === 0) return out;
  const n = mealsPerDay(ctx.data, date);

  // C1 栄養3区分（1回ごと）
  for (let meal = 1; meal <= n; meal++) {
    const ms = menus.filter((m) => Number(m.meal_no) === meal);
    if (!ms.length) continue;
    const set = new Set<Nutrition>();
    ms.forEach((m) => {
      const s = ctx.stocks.get(m.stock_id);
      if (s) stockNutritions(s, ctx.ings).forEach((x) => set.add(x));
    });
    const missing = (['carb', 'protein', 'vitamin'] as Nutrition[]).filter((x) => !set.has(x));
    if (missing.length) {
      out.push({ level: 'warn', code: 'nutrition', meal, msg: `${meal}回目：${missing.map((x) => NUTRITION_LABEL[x]).join('・')}がありません` });
    }
  }

  // C12 NG食材 / C2 単体NG / C13 苦手
  const now = today();
  const acked = approvedMsgs(ctx.data, date);
  for (const m of menus) {
    const s = ctx.stocks.get(m.stock_id);
    if (!s) continue;
    const list = stockIngredients(s, ctx.ings);
    const meal = Number(m.meal_no);
    list.filter((i) => i.status === 'ng').forEach((i) => {
      out.push({ level: 'err', code: 'ng', meal, msg: `${meal}回目：「${i.name}」は反応ありの食材です` });
    });
    if (list.length === 1) {
      const i = list[0];
      const sameSlot = menus.filter((x) => x.meal_no === m.meal_no && x.slot === m.slot && x.id !== m.id);
      if (isTrue(i.solo_ng) && sameSlot.length === 0) {
        out.push({ level: 'warn', code: 'solo', meal, msg: `${meal}回目：「${i.name}」は単体NGです（ミックスや他の食材と一緒に）` });
      }
      if (i.preference === 'dislike') {
        const msg = `${meal}回目：「${i.name}」は苦手な食材です（混ぜると食べやすいかも）`;
        // 食べ終わった回には新しく出さない（以前に承認した警告は承認済みとして残す）
        if (!isPastMeal(ctx, m, now) || acked.has(msg)) out.push({ level: 'warn', code: 'dislike', meal, msg });
      }
    }
  }

  // C3 1日の重複（主食枠を除く・栄養区分の無いだし等も除く）
  // 同じ回の中で重なるのはOK（例：野菜だし＋人参）。別の回にまたがったら警告
  const count = new Map<string, Set<string>>();
  for (const m of menus) {
    if (m.slot === 'staple') continue;
    for (const i of menuIngredients(ctx, m)) {
      if (!i.nutrition) continue;
      if (!count.has(i.id)) count.set(i.id, new Set());
      count.get(i.id)!.add(m.meal_no);
    }
  }
  for (const [id, meals] of count) {
    if (meals.size >= 2) {
      out.push({ level: 'warn', code: 'dup', msg: `「${ctx.ings.get(id)?.name}」が1日に${meals.size}回入っています（${[...meals].sort().join('・')}回目）` });
    }
  }

  // C5〜C6 新食材
  const rules = newFoodRules(ctx.data);
  const news = newIngredientsOn(ctx, date, nfd);
  const dow = parseDate(date).getDay();
  const dayRule = rules.by_weekday[WEEKDAY_KEYS[dow]];
  for (const [id, meal] of news) {
    const i = ctx.ings.get(id)!;
    if (dayRule === 'none') {
      out.push({ level: 'err', code: 'new_day', meal, msg: `${DOW_JA[dow]}曜日は新食材を入れられません：「${i.name}」` });
    } else if (dayRule === 'low_only' && i.risk !== 'low') {
      out.push({ level: 'err', code: 'new_day', meal, msg: `${DOW_JA[dow]}曜日の新食材は野菜・果物・いも類のみ：「${i.name}」` });
    }
    if (rules.meal_no && meal !== rules.meal_no) {
      out.push({ level: 'warn', code: 'new_meal', meal, msg: `新食材「${i.name}」は${rules.meal_no}回目に入れるのがおすすめです` });
    }
  }
  if (news.size > rules.max_per_day) {
    out.push({
      level: 'err', code: 'new_count',
      msg: `新食材は1日${rules.max_per_day}品までです（${[...news.keys()].map((id) => ctx.ings.get(id)?.name).join('・')}）`,
    });
  }

  // C7 鉄分
  if (!menus.some((m) => menuIngredients(ctx, m).some((i) => isTrue(i.iron)))) {
    out.push({ level: 'warn', code: 'iron', msg: '鉄分を含む食材がありません（ほうれん草・小松菜・きなこ・卵黄など）' });
  }

  // C9 段階の飛ばし（段階の機能を使うときだけ）
  for (const m of stagesEnabled(ctx.data) ? menus : []) {
    if (m.stage_index === '') continue;
    for (const i of menuIngredients(ctx, m)) {
      const stages = parseStages(i.stages);
      if (!stages.length) continue;
      const cur = Number(i.stage_index) || 0;
      if (Number(m.stage_index) > cur + 1) {
        out.push({ level: 'warn', code: 'stage', meal: Number(m.meal_no), msg: `「${i.name}」の段階を飛ばしています（今：${stages[cur]}）` });
      }
    }
  }

  // C10 在庫不足（今日以降）：前の日から順に在庫を使っていき、尽きたあとの日だけに出す
  if (date >= today()) {
    const seen = new Set<string>();
    for (const m of menus) {
      if (seen.has(m.stock_id) || m.eaten !== 'planned') continue;
      seen.add(m.stock_id);
      const s = ctx.stocks.get(m.stock_id);
      if (!s) continue;
      const qty = Number(s.quantity) || 0;
      const before = plannedUntil(ctx.data, s.id, date, false);
      const upto = plannedUntil(ctx.data, s.id, date, true);
      const short = Math.min(upto - before, upto - qty);
      if (short <= 0) continue;
      // 明日までの分は「作らないと間に合わない」ので警告、それより先は「作る予定」のお知らせ
      if (date <= addDays(today(), 1)) {
        out.push({ level: 'warn', code: 'stock', msg: `在庫不足：「${s.name}」がこの日の分 ${short} 個足りません（早めに作りましょう）` });
      } else {
        out.push({ level: 'info', code: 'stock', msg: `作る予定：「${s.name}」をこの日までに ${short} 個作る必要があります` });
      }
    }
  }

  return out;
}

export function worstLevel(alerts: Alert[]): Level | null {
  if (alerts.some((a) => a.level === 'err')) return 'err';
  if (alerts.some((a) => a.level === 'warn')) return 'warn';
  if (alerts.some((a) => a.level === 'info')) return 'info';
  return null;
}

/** 定期食材：その日にアレルゲンを含む献立があるか */
export function hasAllergen(ctx: Ctx, date: string, allergen: string): boolean {
  return dayMenus(ctx, date).some((m) => m.eaten !== 'skipped' && menuIngredients(ctx, m).some((i) => i.allergen === allergen));
}

/** 指定日より前で、アレルゲンを最後に食べた（食べる予定の）日 */
export function lastAllergenDate(ctx: Ctx, allergen: string, before: string): string | null {
  let last: string | null = null;
  for (const m of ctx.data.menus) {
    if (m.date >= before || m.eaten === 'skipped') continue;
    if (Number(m.meal_no) > mealsPerDay(ctx.data, m.date)) continue;
    if (menuIngredients(ctx, m).some((i) => i.allergen === allergen) && (!last || m.date > last)) last = m.date;
  }
  return last;
}

/**
 * ストックを枠に追加したときに新しく出るチェック結果（在庫・栄養・鉄分は除く）。
 * base に渡した ID は「もう選んである」ものとして先に入れ、そこから stockIds を足したときの差を返す。
 */
export function addedAlerts(data: AllData, date: string, meal: number, slot: string, stockIds: string[], base: string[] = []): Alert[] {
  const trial = (ids: string[], tag: string): Menu[] => ids.map((id, i) => ({
    id: `__trial_${tag}${i}`, date, meal_no: String(meal), slot: slot as Menu['slot'], stock_id: id, qty: '1', stage_index: '',
    source: 'manual', locked: 'FALSE', eaten: 'planned', reaction: '', note: '', updated_at: '', updated_by: '',
  }));
  const c0 = makeCtx({ ...data, menus: [...data.menus, ...trial(base, 'b')] });
  const c1 = makeCtx({ ...data, menus: [...data.menus, ...trial(base, 'b'), ...trial(stockIds, 'a')] });
  const before = new Set(dayChecks(c0, date, newFoodDates(c0)).map((a) => a.msg));
  return dayChecks(c1, date, newFoodDates(c1)).filter((a) => !before.has(a.msg) && !['stock', 'nutrition', 'iron'].includes(a.code));
}
