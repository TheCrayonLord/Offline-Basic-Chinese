import { art } from '../art/ui';

/** Small element builder: `h('button', { class: 'btn', 'data-testid': 'x' }, 'Text')`. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean> = {},
  ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false) continue;
    el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children);
  return el;
}

/** Wraps an SVG string from src/art in a span so it can be appended as a node. */
export function svg(markup: string, cls = 'art-wrap'): HTMLSpanElement {
  const span = h('span', { class: cls, 'aria-hidden': 'true' });
  span.innerHTML = markup;
  return span;
}

/** The standard top bar of every non-menu screen: back button, title, optional right-hand slot. */
export function topBar(title: string, onBack: () => void, right?: Node): HTMLElement {
  const back = h('button', { class: 'btn-icon', 'data-testid': 'back-to-menu', 'aria-label': 'Back to menu' }, svg(art('back', 28)));
  back.addEventListener('click', onBack);
  return h('header', { class: 'topbar' }, back, h('h1', { class: 'topbar-title' }, title), right ?? h('span', { class: 'topbar-spacer' }));
}
