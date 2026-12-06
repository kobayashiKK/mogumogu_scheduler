export function newId(prefix) {
    const b = new Uint8Array(5);
    crypto.getRandomValues(b);
    return `${prefix}_${Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')}`;
}
