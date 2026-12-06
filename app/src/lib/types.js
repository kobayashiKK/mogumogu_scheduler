// スプレッドシートの各タブに対応する型。シート上はすべて文字列で保存される。
export const SLOTS = [
    { key: 'staple', label: '主食' },
    { key: 'main', label: '主菜' },
    { key: 'side', label: '副菜' },
    { key: 'dessert', label: 'デザート' },
];
export const NUTRITION_LABEL = {
    carb: '炭水化物',
    protein: 'たんぱく質',
    vitamin: 'ビタミン・ミネラル',
};
export const ALLERGEN_LABEL = {
    egg: '卵',
    wheat: '小麦',
    milk: '乳',
    soy: '大豆',
    fish: '魚',
    nuts: 'ナッツ',
    peanut: 'ピーナッツ',
};
export const KIND_LABEL = {
    single: '単品',
    homemade: '手作りミックス',
    commercial: '市販品',
};
export const STATUS_LABEL = {
    untried: '未食',
    watching: '様子見',
    tried: '既食',
    ng: 'NG',
};
export const PREFERENCE_LABEL = {
    '': '-',
    like: '好き',
    normal: '普通',
    dislike: '苦手',
};
