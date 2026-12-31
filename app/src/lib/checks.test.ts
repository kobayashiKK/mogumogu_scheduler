import { describe, expect, it, vi } from 'vitest';
import { splitApproved } from './acks';
import { autoPlace } from './auto';
import { addedAlerts, dayChecks, makeCtx, newFoodDates } from './checks';
import { applyRecords, stageSuggestions, unrecordedMeals } from './record';
import type { AllData, Ingredient, Menu, Stock } from './types';

const ing = (id: string, nutrition: Ingredient['nutrition'], o: Partial<Ingredient> = {}): Ingredient => ({
  id, name: id, nutrition, iron: 'FALSE', allergen: '', risk: 'low', status: 'tried', first_date: '', solo_ng: 'FALSE',
  preference: 'normal', stages: '', stage_index: '', note: '', updated_at: 'x', updated_by: '', ...o,
});
const stock = (id: string, ids: string, o: Partial<Stock> = {}): Stock => ({
  id, name: id, kind: 'single', ingredient_ids: ids, slots: '', amount: '1', unit: '小さじ', quantity: '10', made_date: '2026-12-01',
  stage_index: '', active: 'TRUE', note: '', updated_at: 'x', updated_by: '', ...o,
});
let seq = 0;
const menu = (date: string, meal: number, slot: Menu['slot'], stock_id: string, o: Partial<Menu> = {}): Menu => ({
  id: `m${++seq}`, date, meal_no: String(meal), slot, stock_id, qty: '1', stage_index: '', source: 'manual', locked: 'FALSE',
  eaten: 'planned', reaction: '', note: '', updated_at: 'x', updated_by: '', ...o,
});

function fixture(menus: Menu[], extra: Partial<AllData> = {}): AllData {
  return {
    ingredients: [
      ing('rice', 'carb'),
      ing('tofu', 'protein', { allergen: 'soy', risk: 'mid' }),
      ing('carrot', 'vitamin'),
      ing('spinach', 'vitamin', { iron: 'TRUE' }),
      ing('onion', 'vitamin', { solo_ng: 'TRUE' }),
      ing('shirasu', 'protein', { preference: 'dislike', risk: 'mid' }),
      ing('yolk', 'protein', { allergen: 'egg', iron: 'TRUE', risk: 'high', stages: JSON.stringify(['a', 'b', 'c']), stage_index: '0' }),
      ing('broc', 'vitamin', { status: 'untried' }),
      ing('cod', 'protein', { status: 'untried', risk: 'mid', allergen: 'fish' }),
      ing('peas', 'vitamin', { status: 'untried' }),
      ...(extra.ingredients ?? []),
    ],
    stocks: [
      stock('s_rice', 'rice'), stock('s_tofu', 'tofu'), stock('s_carrot', 'carrot'), stock('s_spin', 'spinach'),
      stock('s_onion', 'onion'), stock('s_mix', 'carrot,onion'), stock('s_shirasu', 'shirasu'), stock('s_yolk', 'yolk', { quantity: '3' }),
      stock('s_broc', 'broc'), stock('s_cod', 'cod'), stock('s_peas', 'peas'),
      ...(extra.stocks ?? []),
    ],
    menus,
    meal_counts: [{ id: 'mc', start_date: '2026-01-01', meals_per_day: '2', note: '', updated_at: '', updated_by: '' }],
    settings: extra.settings ?? [],
  };
}

const codes = (data: AllData, date: string) => {
  const ctx = makeCtx(data);
  return dayChecks(ctx, date, newFoodDates(ctx)).map((a) => `${a.level}:${a.code}`);
};

// 2026-12-07 月, 12-10 木, 12-12 土, 12-13 日
describe('dayChecks', () => {
  it('バランスが取れていれば鉄分以外は出ない', () => {
    const d = fixture([menu('2026-12-07', 1, 'staple', 's_rice'), menu('2026-12-07', 1, 'main', 's_tofu'), menu('2026-12-07', 1, 'side', 's_spin')]);
    expect(codes(d, '2026-12-07')).toEqual([]);
  });
  it('栄養不足・鉄分なし', () => {
    const d = fixture([menu('2026-12-07', 1, 'staple', 's_rice')]);
    expect(codes(d, '2026-12-07')).toEqual(['warn:nutrition', 'warn:iron']);
  });
  it('主食以外の重複は警告、主食の重複はOK', () => {
    const d = fixture([
      menu('2026-12-07', 1, 'staple', 's_rice'), menu('2026-12-07', 2, 'staple', 's_rice'),
      menu('2026-12-07', 1, 'side', 's_carrot'), menu('2026-12-07', 2, 'side', 's_mix'),
    ]);
    expect(codes(d, '2026-12-07').filter((c) => c.includes('dup'))).toEqual(['warn:dup']);
  });
  it('同じ回の中で同じ食材が重なるのは重複にしない（だし＋単品など）', () => {
    const d = fixture([menu('2026-12-07', 1, 'main', 's_mix'), menu('2026-12-07', 1, 'side', 's_carrot')]);
    expect(codes(d, '2026-12-07')).not.toContain('warn:dup');
  });
  it('仮ストック（食材未登録）を入れてもチェックが落ちない', () => {
    const d = fixture([menu('2026-12-07', 1, 'main', 's_draft')], { stocks: [stock('s_draft', '', { quantity: '0' })] });
    expect(codes(d, '2026-12-07')).toContain('warn:nutrition');
  });
  it('単体NGは単独のときだけ、苦手は単品なら警告', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 9));
    const alone = fixture([menu('2026-12-07', 1, 'side', 's_onion'), menu('2026-12-07', 1, 'main', 's_shirasu')]);
    expect(codes(alone, '2026-12-07')).toContain('warn:solo');
    expect(codes(alone, '2026-12-07')).toContain('warn:dislike');
    const mixed = fixture([menu('2026-12-07', 1, 'side', 's_mix')]);
    expect(codes(mixed, '2026-12-07')).not.toContain('warn:solo');
    vi.useRealTimers();
  });
  it('日曜の新食材はエラー、木曜は低リスクのみ、1日1品まで', () => {
    expect(codes(fixture([menu('2026-12-13', 1, 'side', 's_broc')]), '2026-12-13')).toContain('err:new_day');
    expect(codes(fixture([menu('2026-12-10', 1, 'side', 's_broc')]), '2026-12-10')).not.toContain('err:new_day');
    expect(codes(fixture([menu('2026-12-10', 1, 'main', 's_cod')]), '2026-12-10')).toContain('err:new_day');
    const two = fixture([menu('2026-12-07', 1, 'side', 's_broc'), menu('2026-12-07', 1, 'main', 's_cod')]);
    expect(codes(two, '2026-12-07')).toContain('err:new_count');
    const meal2 = fixture([menu('2026-12-07', 2, 'side', 's_broc')]);
    expect(codes(meal2, '2026-12-07')).toContain('warn:new_meal');
  });
  it('新食材は最初の日だけ', () => {
    const d = fixture([menu('2026-12-07', 1, 'side', 's_broc'), menu('2026-12-13', 1, 'side', 's_broc')]);
    expect(codes(d, '2026-12-13')).not.toContain('err:new_day');
  });
  it('NG食材はエラー', () => {
    const d = fixture([menu('2026-12-07', 1, 'side', 's_x')], {
      ingredients: [ing('bad', 'vitamin', { status: 'ng' })], stocks: [stock('s_x', 'bad')],
    });
    expect(codes(d, '2026-12-07')).toContain('err:ng');
  });
});

describe('autoPlace', () => {
  it('卵を間隔を空けて週3回、1回目の主菜に置く（在庫の範囲で）', () => {
    const d = fixture([], {
      settings: [{ key: 'periodic_rules', value: JSON.stringify([
        { allergen: 'egg', label: '卵', per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'], meal_no: 1, enabled: true },
      ]), note: '', updated_at: '', updated_by: '' }],
    });
    const r = autoPlace(d, '2026-12-07', '2026-12-07');
    expect(r.adds.map((m) => m.date)).toEqual(['2026-12-07', '2026-12-09', '2026-12-11']);
    expect(r.adds.every((m) => m.meal_no === '1' && m.slot === 'main' && m.source === 'auto' && m.stage_index === '0')).toBe(true);
    expect(r.reports[0].shortfall).toBe(0);
  });
  it('入れる回を複数選べる（1回目が埋まっていれば2回目に置く）', () => {
    const d = fixture([menu('2026-12-07', 1, 'main', 's_tofu')], {
      settings: [{ key: 'periodic_rules', value: JSON.stringify([
        { allergen: 'egg', label: '卵', per_week: 1, min_gap: 2, max_gap: 3, slots: ['main'], meals: [1, 2], enabled: true },
      ]), note: '', updated_at: '', updated_by: '' }],
    });
    const r = autoPlace(d, '2026-12-07', '2026-12-07');
    expect(r.adds.map((m) => `${m.date}:${m.meal_no}`)).toEqual(['2026-12-07:2']);
  });
  it('手入力済みの日はそのまま、自動分は置き直す、在庫不足を報告', () => {
    const d = fixture(
      [menu('2026-12-08', 1, 'main', 's_yolk'), menu('2026-12-10', 1, 'main', 's_yolk', { source: 'auto' })],
      {
        settings: [{ key: 'periodic_rules', value: JSON.stringify([
          { allergen: 'egg', label: '卵', per_week: 3, min_gap: 2, max_gap: 3, slots: ['main'], meal_no: 1, enabled: true },
        ]), note: '', updated_at: '', updated_by: '' }],
      },
    );
    d.stocks = d.stocks.map((s) => (s.id === 's_yolk' ? { ...s, quantity: '2' } : s));
    const r = autoPlace(d, '2026-12-07', '2026-12-07');
    expect(r.removes.map((m) => m.date)).toEqual(['2026-12-10']);
    expect(r.adds.map((m) => m.date)).toEqual(['2026-12-10']);
    expect(r.reports[0].shortfall).toBe(1);
    expect(r.reports[0].notes[0]).toContain('在庫');
  });
  it('新食材の定期食材は日曜を避ける', () => {
    const d = fixture([], {
      ingredients: [ing('walnut', 'protein', { allergen: 'nuts', status: 'untried', risk: 'high' })],
      stocks: [stock('s_walnut', 'walnut')],
      settings: [{ key: 'periodic_rules', value: JSON.stringify([
        { allergen: 'nuts', label: 'ナッツ', per_week: 1, min_gap: 6, max_gap: 7, slots: ['dessert'], meal_no: 1, enabled: true },
      ]), note: '', updated_at: '', updated_by: '' }],
    });
    const r = autoPlace(d, '2026-12-07', '2026-12-12'); // 土曜から：土(高リスク不可)・日(不可) → 置けない
    expect(r.adds).toEqual([]);
    expect(r.reports[0].shortfall).toBe(1);
  });
});

describe('applyRecords', () => {
  it('食べたら在庫を減らし、新食材の初回日と状態を記録。取り消すと在庫を戻す', () => {
    const m1 = menu('2026-12-07', 1, 'side', 's_broc', { qty: '2' });
    const m2 = menu('2026-12-07', 1, 'staple', 's_rice');
    const d = fixture([m1, m2]);
    const r = applyRecords(makeCtx(d), [
      { menu: m1, eaten: 'eaten', reaction: 'watch' },
      { menu: m2, eaten: 'skipped', reaction: '' },
    ]);
    expect(r.stocks.map((s) => `${s.id}:${s.quantity}`)).toEqual(['s_broc:8']);
    expect(r.ingredients.map((i) => `${i.id}:${i.status}:${i.first_date}`)).toEqual(['broc:watching:2026-12-07']);
    const d2 = { ...d, menus: [r.menus[0], m2], stocks: d.stocks.map((s) => (s.id === 's_broc' ? r.stocks[0] : s)) };
    const back = applyRecords(makeCtx(d2), [{ menu: r.menus[0], eaten: 'skipped', reaction: '' }]);
    expect(back.stocks[0].quantity).toBe('10');
  });
  it('昨日までの未記録の回を古い順に集める（今日・記録済み・回数の範囲外・14日より前は除く）', () => {
    const d = fixture([
      menu('2026-12-12', 1, 'staple', 's_rice'), // 今日
      menu('2026-12-11', 2, 'staple', 's_rice'),
      menu('2026-12-11', 1, 'staple', 's_rice', { eaten: 'eaten' }),
      menu('2026-12-11', 1, 'side', 's_carrot'), // 同じ回の一部だけ未記録
      menu('2026-12-10', 1, 'staple', 's_rice', { eaten: 'skipped' }),
      menu('2026-12-10', 3, 'staple', 's_rice'), // 2回食なので画面に出ない回
      menu('2026-12-10', 2, 'staple', 's_none'), // 削除されたストック
      menu('2026-11-28', 1, 'staple', 's_rice'), menu('2026-11-28', 1, 'main', 's_tofu'),
      menu('2026-11-27', 1, 'staple', 's_rice'),
    ]);
    const r = unrecordedMeals(makeCtx(d), '2026-12-12');
    expect(r.map((x) => `${x.date}:${x.meal}:${x.menus.map((m) => m.stock_id)}`)).toEqual([
      '2026-11-28:1:s_rice,s_tofu', '2026-12-11:1:s_carrot', '2026-12-11:2:s_rice',
    ]);
  });
  it('何日分かをまとめて記録すると在庫は合計で減り、初回日は実際に食べた最初の日になる', () => {
    const ms = ['2026-12-07', '2026-12-08', '2026-12-09'].map((dt) => menu(dt, 1, 'side', 's_broc'));
    const r = applyRecords(makeCtx(fixture(ms)), [
      { menu: ms[0], eaten: 'skipped', reaction: '' },
      { menu: ms[1], eaten: 'eaten', reaction: 'watch' },
      { menu: ms[2], eaten: 'partial', reaction: 'none' },
    ]);
    expect(r.stocks.map((s) => `${s.id}:${s.quantity}`)).toEqual(['s_broc:8']);
    expect(r.ingredients.map((i) => `${i.id}:${i.status}:${i.first_date}`)).toEqual(['broc:watching:2026-12-08']);
  });
  it('在庫を変えずに記録できる。あとで取り消しても在庫は増えず、「在庫も減らす」に直せば減る', () => {
    const m1 = menu('2026-12-07', 1, 'side', 's_broc', { note: 'メモ' });
    const d = fixture([m1]);
    const r = applyRecords(makeCtx(d), [{ menu: m1, eaten: 'eaten', reaction: 'none', keepStock: true }]);
    expect(r.stocks).toEqual([]);
    expect(r.ingredients.map((i) => `${i.id}:${i.status}:${i.first_date}`)).toEqual(['broc:tried:2026-12-07']);
    expect(r.menus[0]).toMatchObject({ eaten: 'eaten', note: 'メモ［在庫は変えずに記録］' });
    const ctx2 = makeCtx({ ...d, menus: r.menus });
    const skip = applyRecords(ctx2, [{ menu: r.menus[0], eaten: 'skipped', reaction: '' }]);
    expect(skip.stocks).toEqual([]);
    expect(skip.menus[0].note).toBe('メモ');
    expect(applyRecords(ctx2, [{ menu: r.menus[0], eaten: 'partial', reaction: 'none', keepStock: true }]).stocks).toEqual([]);
    expect(applyRecords(ctx2, [{ menu: r.menus[0], eaten: 'eaten', reaction: 'none' }]).stocks[0].quantity).toBe('9');
  });
  it('すでに在庫を減らした記録は、「在庫は変えない」を選んでも食べなかったに直せば戻る', () => {
    const m1 = menu('2026-12-07', 1, 'staple', 's_rice', { eaten: 'eaten' });
    const ctx = makeCtx(fixture([m1]));
    const same = applyRecords(ctx, [{ menu: m1, eaten: 'eaten', reaction: 'none', keepStock: true }]);
    expect(same.stocks).toEqual([]);
    expect(same.menus[0].note).toBe('');
    expect(applyRecords(ctx, [{ menu: m1, eaten: 'skipped', reaction: '', keepStock: true }]).stocks[0].quantity).toBe('11');
  });
  it('段階を3回クリアしたら次の段階を提案', () => {
    const ms = ['2026-12-01', '2026-12-03', '2026-12-05'].map((dt) => menu(dt, 1, 'main', 's_yolk', { stage_index: '0', eaten: 'eaten', reaction: 'none' }));
    // 段階の機能が停止中（既定）なら提案しない
    expect(stageSuggestions(makeCtx(fixture(ms)))).toEqual([]);
    const on = { settings: [{ key: 'stages_enabled', value: 'TRUE', note: '', updated_at: '', updated_by: '' }] };
    const s = stageSuggestions(makeCtx(fixture(ms, on)));
    expect(s.map((x) => `${x.ing.id}:${x.current}->${x.next}`)).toEqual(['yolk:a->b']);
  });
  it('段階の飛ばし（C9）は段階の機能を使うときだけ', () => {
    const ms = [menu('2026-12-08', 1, 'main', 's_yolk', { stage_index: '2' })];
    expect(codes(fixture(ms), '2026-12-08')).not.toContain('warn:stage');
    const on = { settings: [{ key: 'stages_enabled', value: 'TRUE', note: '', updated_at: '', updated_by: '' }] };
    expect(codes(fixture(ms, on), '2026-12-08')).toContain('warn:stage');
  });
});

describe('在庫切れの予定（作る予定）', () => {
  it('明日までは警告、それより先はお知らせ', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 9));
    try {
      const out = { stocks: [stock('s_none', 'carrot', { quantity: '0', active: 'FALSE' })] };
      const d = fixture([
        menu('2026-12-07', 1, 'side', 's_none'),
        menu('2026-12-10', 1, 'side', 's_none'),
      ], out);
      expect(codes(d, '2026-12-07')).toContain('warn:stock');
      expect(codes(d, '2026-12-10')).toContain('info:stock');
      expect(codes(d, '2026-12-10')).not.toContain('warn:stock');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('在庫が尽きたあとの予定だけに在庫不足を出す', () => {
  it('在庫1で2回入れたら、1回目は出ず2回目だけ', async () => {
    const { vi } = await import('vitest');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 9));
    try {
      const one = { stocks: [stock('s_one', 'carrot', { quantity: '1' })] };
      const d = fixture([
        menu('2026-12-07', 1, 'side', 's_one'),
        menu('2026-12-08', 1, 'side', 's_one'),
        menu('2026-12-10', 1, 'side', 's_one'),
      ], one);
      expect(codes(d, '2026-12-07')).not.toContain('warn:stock');
      expect(codes(d, '2026-12-07')).not.toContain('info:stock');
      expect(codes(d, '2026-12-08')).toContain('info:stock');
      const msg = dayChecks(makeCtx(d), '2026-12-10', newFoodDates(makeCtx(d))).find((a) => a.code === 'stock')!.msg;
      expect(msg).toContain('1 個');
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('作るものリストの「足りなくなる日」', () => {
  it('在庫を予定の順に使い、尽きた予定の日を返す', async () => {
    const { vi } = await import('vitest');
    const { shortageDate } = await import('./model');
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 6, 9));
    try {
      const two = { stocks: [stock('s_two', 'carrot', { quantity: '2' })] };
      const d = fixture([
        menu('2026-12-12', 1, 'side', 's_two'),
        menu('2026-12-07', 2, 'side', 's_two'),
        menu('2026-12-07', 1, 'side', 's_two'),
        menu('2026-12-05', 1, 'side', 's_two'), // 過去の予定は数えない
      ], two);
      expect(shortageDate(d, 's_two')).toBe('2026-12-12');
      d.menus.pop();
      d.menus.pop();
      expect(shortageDate(d, 's_two')).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('まだ作っていないストック（仮）', () => {
  it('食材なし、または作成日なしで在庫 0 なら仮', async () => {
    const { isUnmade } = await import('./model');
    expect(isUnmade(stock('a', ''))).toBe(true);
    expect(isUnmade(stock('b', 'carrot', { made_date: '', quantity: '0' }))).toBe(true);
    expect(isUnmade(stock('c', 'carrot', { made_date: '2026-12-01', quantity: '0' }))).toBe(false); // 作ったが使い切った
    expect(isUnmade(stock('d', 'carrot', { made_date: '', quantity: '2' }))).toBe(false);
  });
});

describe('苦手の警告は食べ終わった回には新しく出さない', () => {
  const run = (fn: () => void) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 10, 18)); // 今日 = 12/10
    try {
      fn();
    } finally {
      vi.useRealTimers();
    }
  };
  const dislikes = (data: AllData, date: string) => {
    const ctx = makeCtx(data);
    return dayChecks(ctx, date, newFoodDates(ctx)).filter((a) => a.code === 'dislike').map((a) => a.meal);
  };
  it('昨日以前の回には出さず、明日以降には出す', () => run(() => {
    const d = fixture([menu('2026-12-09', 1, 'main', 's_shirasu', { eaten: 'eaten' }), menu('2026-12-11', 1, 'main', 's_shirasu')]);
    expect(dislikes(d, '2026-12-09')).toEqual([]);
    expect(dislikes(d, '2026-12-11')).toEqual([1]);
  }));
  it('今日は「食べた」を記録した回まで出さず、そのあとの回には出す', () => run(() => {
    const d = fixture([
      menu('2026-12-10', 1, 'main', 's_shirasu', { eaten: 'eaten' }),
      menu('2026-12-10', 2, 'main', 's_shirasu'),
    ]);
    expect(dislikes(d, '2026-12-10')).toEqual([2]);
    // 2回目を記録したら、記録し忘れた1回目も含めて出さない
    const d2 = fixture([
      menu('2026-12-10', 1, 'main', 's_shirasu'),
      menu('2026-12-10', 2, 'main', 's_shirasu', { eaten: 'partial' }),
    ]);
    expect(dislikes(d2, '2026-12-10')).toEqual([]);
  }));
  it('以前に承認した苦手の警告は、承認済みとして残す', () => run(() => {
    const msg = '1回目：「shirasu」は苦手な食材です（混ぜると食べやすいかも）';
    const d = fixture([menu('2026-12-09', 1, 'main', 's_shirasu', { eaten: 'eaten' })], {
      settings: [{ key: 'ack:2026-12-09', value: JSON.stringify([msg]), note: '', updated_at: '', updated_by: '' }],
    });
    const ctx = makeCtx(d);
    const { open, approved } = splitApproved(d, '2026-12-09', dayChecks(ctx, '2026-12-09', newFoodDates(ctx)));
    expect(approved.map((a) => a.msg)).toEqual([msg]);
    expect(open.filter((a) => a.code === 'dislike')).toEqual([]);
  }));
});

describe('複数のストックを選んで追加するときの警告（addedAlerts）', () => {
  it('1品ずつなら出ないが、新食材を2品まとめて選ぶと「新食材2品」が出る', () => {
    const d = fixture([menu('2026-12-07', 1, 'staple', 's_rice')]);
    const codesOf = (ids: string[], base: string[] = []) => addedAlerts(d, '2026-12-07', 1, 'side', ids, base).map((a) => a.code);
    expect(codesOf(['s_broc'])).not.toContain('new_count');
    expect(codesOf(['s_broc', 's_peas'])).toContain('new_count');
    // ほかに選んであるもの（base）を入れた状態から足すと、一覧の印にも出る
    expect(codesOf(['s_peas'], ['s_broc'])).toContain('new_count');
  });
});
