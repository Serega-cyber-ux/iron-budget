// Минимальная заглушка DOM для тестов без браузера.
class Node {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.listeners = {}; this.style = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  get textContent() { return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join(''); }
  find(test) {
    for (const c of this.children) {
      if (typeof c === 'string') continue;
      const hit = test(c) ? c : c.find(test);
      if (hit) return hit;
    }
    return null;
  }
}
export const doc = { createElement: (t) => new Node(t), createElementNS: (_, t) => new Node(t) };
export const node = () => new Node('div');
