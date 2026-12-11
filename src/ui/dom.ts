/** Create an element with an optional class and text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** Link to the public data browser (db.html), for checking an answer. */
export function dataLink(text = 'Browse the data'): HTMLAnchorElement {
  const a = el('a', 'data-link', text);
  a.href = 'db.html';
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
}
