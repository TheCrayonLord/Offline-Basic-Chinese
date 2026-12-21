import { art } from '../../art/ui';
import { foodArt } from '../../art/food';
import { upgradeArt } from '../../art/stall';
import { sfx } from '../../core/audio';
import { WORD_BY_ID } from '../../core/words';
import { h, svg, topBar } from '../../ui/dom';
import type { App } from '../../ui/router';
import { buy, shopItems, type ShopItem } from './shop';

/** The between-days shop: new dishes (new words) and stall upgrades. Replaces the contents of `root`. */
export function showShop(root: HTMLElement, app: App, onDone: () => void): void {
  let bought: string | null = null;

  function item(it: ShopItem): HTMLElement {
    const w = it.wordId ? WORD_BY_ID[it.wordId] : undefined;
    const pic = w?.stall ? foodArt(w.stall.icon, 56) : upgradeArt(it.kind === 'tray' ? 'tray' : 'patience', 56);
    const text = w
      ? h('span', { class: 'shop-item-text' },
        h('span', { class: 'hanzi shop-item-hanzi', lang: 'zh-CN' }, w.hanzi),
        ...(app.save.settings.pinyin === 'never' ? [] : [h('span', { class: 'pinyin' }, w.pinyin)]),
        h('span', { class: 'shop-item-en' }, `New dish: ${w.english}`))
      : h('span', { class: 'shop-item-text' }, h('span', { class: 'shop-item-title' }, it.label));
    const afford = app.save.coins >= it.cost;
    const b = h('button', { class: 'shop-item', 'data-shop': it.id, disabled: !afford, 'aria-label': `Buy ${it.label} for ${it.cost} coins` },
      svg(pic, 'art-wrap shop-item-art'), text,
      h('span', { class: 'chip shop-cost' }, svg(art('coin', 22)), String(it.cost)));
    b.addEventListener('click', () => {
      const before = app.save;
      app.update(s => buy(s, it.id));
      if (app.save === before) return;
      bought = w ? `${w.hanzi} is on tomorrow's menu.` : `${it.label} bought.`;
      sfx('coin', app.save);
      render();
    });
    return b;
  }

  function render(): void {
    const items = shopItems(app.save);
    const done = h('button', { class: 'btn btn-primary shop-done', 'data-testid': 'shop-done' }, 'Done');
    done.addEventListener('click', onDone);
    root.replaceChildren(h('main', { class: 'screen screen-shop', 'data-testid': 'shop-screen' },
      topBar('Shop', onDone),
      h('div', { class: 'shop-head' },
        h('p', { class: 'screen-note' }, 'Spend your takings on new dishes and a better stall.'),
        h('div', { class: 'chip stall-coins', 'aria-label': 'Coins' }, svg(art('coin', 26)), h('span', { 'data-testid': 'shop-coins' }, String(app.save.coins)))),
      ...(bought ? [h('p', { class: 'shop-bought', role: 'status' }, bought)] : []),
      items.length
        ? h('div', { class: 'shop-list' }, ...items.map(item))
        : h('p', { class: 'panel panel-quiet' }, 'Nothing left to buy for now. Open more word sets to find new dishes.'),
      h('div', { class: 'shop-actions' }, done)));
  }

  render();
}
