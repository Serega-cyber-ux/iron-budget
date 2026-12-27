// Одинаковая запись — одинаковый текст, в каком бы порядке ни шли поля.
export const same = (a, b) => canonical(a) === canonical(b);
export function canonical(x) {
  if (Array.isArray(x)) return `[${x.map(canonical).join()}]`;
  if (x && typeof x === 'object') return `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canonical(x[k])}`).join()}}`;
  return JSON.stringify(x) ?? 'null';
}

// Короткий отпечаток, чтобы понять, что запись изменилась
export function print(text) {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
