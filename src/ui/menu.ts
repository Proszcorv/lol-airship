import { GAME_NAME } from '../game/name';
import { dataLink, el } from './dom';

export interface MenuOptions {
  day: number;
  /** 'new': not played today, 'going': started, 'done': finished. */
  daily: 'new' | 'going' | 'done';
  streak: number;
  endlessBest: number;
  onDaily: () => void;
  onEndless: () => void;
}

const fmt = new Intl.NumberFormat('en-US');

/** The title screen shown while the airship waits at the dock. */
export class Menu {
  private readonly root: HTMLDivElement;

  constructor(parent: HTMLElement) {
    this.root = el('div', 'menu');
    this.root.hidden = true;
    parent.appendChild(this.root);
  }

  show(o: MenuOptions): void {
    const dailyLabel = o.daily === 'done' ? `Today's result #${o.day}` : o.daily === 'going' ? `Continue daily #${o.day}` : `Daily flight #${o.day}`;
    const daily = el('button', 'btn primary', dailyLabel);
    const endless = el('button', 'btn', 'Endless mode');
    daily.addEventListener('click', () => this.pick(o.onDaily));
    endless.addEventListener('click', () => this.pick(o.onEndless));

    const buttons = el('div', 'menu-buttons');
    buttons.append(daily, endless);
    const facts: string[] = [];
    if (o.streak > 0) facts.push(`Streak ${o.streak}`);
    if (o.endlessBest > 0) facts.push(`Endless best ${fmt.format(o.endlessBest)} m`);

    this.root.replaceChildren(
      el('h1', 'menu-title', GAME_NAME.toUpperCase()),
      el('p', 'menu-sub', 'From the sewers of Zaun to the stars above Piltover.'),
      el('p', 'menu-how', 'Seven League questions a day. The closer your answer, the higher your airship climbs.'),
      buttons,
      el('p', 'menu-facts', facts.join(' · ')),
      dataLink('Browse champions, items and skins'),
    );
    this.root.hidden = false;
    daily.focus();
  }

  hide(): void {
    this.root.hidden = true;
  }

  private pick(fn: () => void): void {
    this.hide();
    fn();
  }
}
