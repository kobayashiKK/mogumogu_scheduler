// 献立チェック（Phase 2）。日付ごとに警告・エラーの一覧を作る。
import { addDays, parseDate, today } from './dates';
import { ingredientMap, isTrue, mealsPerDay, plannedCount, stockIngredients, stockMap, stockNutritions } from './model';
import { newFoodRules, parseStages, WEEKDAY_KEYS } from './rules';
import { NUTRITION_LABEL } from './types';
export function makeCtx(data) {
    return { data, ings: ingredientMap(data), stocks: stockMap(data) };
}
const consumed = (m) => m.eaten === 'eaten' || m.eaten === 'partial';
export function menuIngredients(ctx, m) {
    const s = ctx.stocks.get(m.stock_id);
    return s ? stockIngredients(s, ctx.ings) : [];
}
/** その日に表示される（食事回数の範囲内の）献立 */
export function dayMenus(ctx, date) {
    const n = mealsPerDay(ctx.data, date);
    return ctx.data.menus
        .filter((m) => m.date === date && Number(m.meal_no) <= n)
        .sort((a, b) => Number(a.meal_no) - Number(b.meal_no));
}
/** 食材ごとに「新食材として食べる日」を求める */
export function newFoodDates(ctx) {
    const res = new Map();
    // まだ食べていない食材は、献立に入っている最初の日
    const firstPlanned = new Map();
    const eatenDates = new Map();
    for (const m of ctx.data.menus) {
        if (m.eaten === 'skipped')
            continue;
        for (const i of menuIngredients(ctx, m)) {
            const cur = firstPlanned.get(i.id);
            if (!cur || m.date < cur)
                firstPlanned.set(i.id, m.date);
            if (consumed(m)) {
                const e = eatenDates.get(i.id);
                if (!e || m.date < e)
                    eatenDates.set(i.id, m.date);
            }
        }
    }
    for (const i of ctx.data.ingredients) {
        if (i.first_date)
            res.set(i.id, i.first_date);
        else if (i.status === 'untried' || !i.status) {
            const d = eatenDates.get(i.id) ?? firstPlanned.get(i.id);
            if (d)
                res.set(i.id, d);
        }
    }
    return res;
}
/** その日の新食材（食材ID → 最初に出る回） */
export function newIngredientsOn(ctx, date, nfd = newFoodDates(ctx)) {
    const res = new Map();
    for (const m of dayMenus(ctx, date)) {
        if (m.eaten === 'skipped')
            continue;
        for (const i of menuIngredients(ctx, m)) {
            if (nfd.get(i.id) === date && !res.has(i.id))
                res.set(i.id, Number(m.meal_no));
        }
    }
    return res;
}
const DOW_JA = ['日', '月', '火', '水', '木', '金', '土'];
export function dayChecks(ctx, date, nfd = newFoodDates(ctx)) {
    const out = [];
    const menus = dayMenus(ctx, date).filter((m) => m.eaten !== 'skipped');
    if (menus.length === 0)
        return out;
    const n = mealsPerDay(ctx.data, date);
    // C1 栄養3区分（1回ごと）
    for (let meal = 1; meal <= n; meal++) {
        const ms = menus.filter((m) => Number(m.meal_no) === meal);
        if (!ms.length)
            continue;
        const set = new Set();
        ms.forEach((m) => {
            const s = ctx.stocks.get(m.stock_id);
            if (s)
                stockNutritions(s, ctx.ings).forEach((x) => set.add(x));
        });
        const missing = ['carb', 'protein', 'vitamin'].filter((x) => !set.has(x));
        if (missing.length) {
            out.push({ level: 'warn', code: 'nutrition', meal, msg: `${meal}回目：${missing.map((x) => NUTRITION_LABEL[x]).join('・')}がありません` });
        }
    }
    // C12 NG食材 / C2 単体NG / C13 苦手
    for (const m of menus) {
        const s = ctx.stocks.get(m.stock_id);
        if (!s)
            continue;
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
                out.push({ level: 'warn', code: 'dislike', meal, msg: `${meal}回目：「${i.name}」は苦手な食材です（混ぜると食べやすいかも）` });
            }
        }
    }
    // C3 1日の重複（主食枠を除く・栄養区分の無いだし等も除く）
    const count = new Map();
    for (const m of menus) {
        if (m.slot === 'staple')
            continue;
        for (const i of menuIngredients(ctx, m)) {
            if (!i.nutrition)
                continue;
            if (!count.has(i.id))
                count.set(i.id, new Set());
            count.get(i.id).add(m.id);
        }
    }
    for (const [id, set] of count) {
        if (set.size >= 2) {
            const meals = [...new Set(menus.filter((m) => set.has(m.id)).map((m) => m.meal_no))];
            out.push({ level: 'warn', code: 'dup', msg: `「${ctx.ings.get(id)?.name}」が1日に${set.size}回入っています（${meals.join('・')}回目）` });
        }
    }
    // C5〜C6 新食材
    const rules = newFoodRules(ctx.data);
    const news = newIngredientsOn(ctx, date, nfd);
    const dow = parseDate(date).getDay();
    const dayRule = rules.by_weekday[WEEKDAY_KEYS[dow]];
    for (const [id, meal] of news) {
        const i = ctx.ings.get(id);
        if (dayRule === 'none') {
            out.push({ level: 'err', code: 'new_day', meal, msg: `${DOW_JA[dow]}曜日は新食材を入れられません：「${i.name}」` });
        }
        else if (dayRule === 'low_only' && i.risk !== 'low') {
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
    // C9 段階の飛ばし
    for (const m of menus) {
        if (m.stage_index === '')
            continue;
        for (const i of menuIngredients(ctx, m)) {
            const stages = parseStages(i.stages);
            if (!stages.length)
                continue;
            const cur = Number(i.stage_index) || 0;
            if (Number(m.stage_index) > cur + 1) {
                out.push({ level: 'warn', code: 'stage', meal: Number(m.meal_no), msg: `「${i.name}」の段階を飛ばしています（今：${stages[cur]}）` });
            }
        }
    }
    // C10 在庫不足（今日以降）
    if (date >= today()) {
        const seen = new Set();
        for (const m of menus) {
            if (seen.has(m.stock_id) || m.eaten !== 'planned')
                continue;
            seen.add(m.stock_id);
            const s = ctx.stocks.get(m.stock_id);
            if (!s)
                continue;
            const remain = (Number(s.quantity) || 0) - plannedCount(ctx.data, s.id);
            if (remain >= 0)
                continue;
            // 明日までの分は「作らないと間に合わない」ので警告、それより先は「作る予定」のお知らせ
            if (date <= addDays(today(), 1)) {
                out.push({ level: 'warn', code: 'stock', msg: `在庫不足：「${s.name}」があと ${-remain} 個必要です（早めに作りましょう）` });
            }
            else {
                out.push({ level: 'info', code: 'stock', msg: `作る予定：「${s.name}」をあと ${-remain} 個作る必要があります` });
            }
        }
    }
    return out;
}
export function worstLevel(alerts) {
    if (alerts.some((a) => a.level === 'err'))
        return 'err';
    if (alerts.some((a) => a.level === 'warn'))
        return 'warn';
    if (alerts.some((a) => a.level === 'info'))
        return 'info';
    return null;
}
/** 定期食材：その日にアレルゲンを含む献立があるか */
export function hasAllergen(ctx, date, allergen) {
    return dayMenus(ctx, date).some((m) => m.eaten !== 'skipped' && menuIngredients(ctx, m).some((i) => i.allergen === allergen));
}
/** 指定日より前で、アレルゲンを最後に食べた（食べる予定の）日 */
export function lastAllergenDate(ctx, allergen, before) {
    let last = null;
    for (const m of ctx.data.menus) {
        if (m.date >= before || m.eaten === 'skipped')
            continue;
        if (Number(m.meal_no) > mealsPerDay(ctx.data, m.date))
            continue;
        if (menuIngredients(ctx, m).some((i) => i.allergen === allergen) && (!last || m.date > last))
            last = m.date;
    }
    return last;
}
