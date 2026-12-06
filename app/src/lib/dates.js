// 日付は 'yyyy-MM-dd' の文字列（ローカル時刻）で扱う
const pad = (n) => String(n).padStart(2, '0');
export function toDateStr(d) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
export function parseDate(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}
export function today() {
    return toDateStr(new Date());
}
export function addDays(s, n) {
    const d = parseDate(s);
    d.setDate(d.getDate() + n);
    return toDateStr(d);
}
/** その日を含む週の月曜日 */
export function weekStart(s) {
    const d = parseDate(s);
    const dow = (d.getDay() + 6) % 7; // 月=0 … 日=6
    d.setDate(d.getDate() - dow);
    return toDateStr(d);
}
export function weekDays(start) {
    return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
export const DOW = ['日', '月', '火', '水', '木', '金', '土'];
export function dow(s) {
    return DOW[parseDate(s).getDay()];
}
/** 12/10（木） */
export function labelMD(s) {
    const d = parseDate(s);
    return `${d.getMonth() + 1}/${d.getDate()}（${DOW[d.getDay()]}）`;
}
export function shortMD(s) {
    const d = parseDate(s);
    return `${d.getMonth() + 1}/${d.getDate()}`;
}
export function diffDays(from, to) {
    return Math.round((parseDate(to).getTime() - parseDate(from).getTime()) / 86400000);
}
export function isValidDate(s) {
    return /^\d{4}-\d{2}-\d{2}$/.test(s);
}
