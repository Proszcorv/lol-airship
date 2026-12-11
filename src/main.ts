import './style.css';
import { CLIMB } from './game/scoring';
import { Game } from './game/state';
import type { Band } from './game/types';
import { mulberry32 } from './render/random';
import { Scene } from './render/scene';
import { RoundCard } from './ui/card';
import { H, W, ZONE } from './render/world';

const wrap = document.getElementById('wrap') as HTMLDivElement;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const hudAlt = document.getElementById('hud-alt') as HTMLElement;

/** Room kept under the stage for the dev panel. */
const DEV_PANEL_H = import.meta.env.DEV ? 96 : 0;

/** Scale the 320x180 stage by whole pixels when there is room for at least 2x. */
function fit(): void {
  const s = Math.min(window.innerWidth / W, (window.innerHeight - DEV_PANEL_H) / H);
  const scale = s >= 2 ? Math.floor(s) : s;
  wrap.style.width = `${Math.floor(W * scale)}px`;
  wrap.style.height = `${Math.floor(H * scale)}px`;
  wrap.style.setProperty('--px', `${scale}px`);
}
fit();
window.addEventListener('resize', fit);

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fmt = new Intl.NumberFormat('hu-HU');
let shownAlt = -1;

const scene = new Scene(canvas, {
  reducedMotion,
  onAltitude: (m) => {
    const r = Math.round(m);
    if (r !== shownAlt) {
      shownAlt = r;
      hudAlt.textContent = `${fmt.format(r)} m`;
    }
  },
});
scene.start();

// ---------------------------------------------------------------- the game

const hudRound = document.getElementById('hud-round') as HTMLElement;
const card = new RoundCard(wrap);
const params = new URLSearchParams(location.search);

/** Until the daily seed exists, every load is a new random game (or ?seed=N). */
function newGame(): void {
  const seed = Number(params.get('seed')) || Math.floor(Math.random() * 2 ** 31);
  const game = new Game(mulberry32(seed));
  const play = () => {
    const round = game.current;
    hudRound.textContent = `${game.index + 1}/${game.rounds.length}`;
    card.ask(round, game.index + 1, game.rounds.length, (id) => {
      const out = game.answer(id);
      scene.setTarget(game.altitude);
      scene.feedback(out.band);
      card.result(round, out, game.done, () => {
        if (game.done) {
          hudRound.textContent = 'vége';
          card.summary(game.altitude, game.bands, () => {
            scene.setTarget(0);
            newGame();
          });
        } else {
          game.next();
          play();
        }
      });
    });
  };
  play();
}

if (import.meta.env.DEV) {
  // ?alt=1200 jumps straight to an altitude (handy for screenshots).
  const alt = Number(params.get('alt'));
  if (alt > 0) scene.jumpTo(alt);
  mountDevPanel(alt > 0 ? alt : 0);
  // ?nocard hides the card for screenshots of the scene alone
  if (!params.has('nocard')) newGame();
} else {
  newGame();
}

/** Dev-only controls to fly through the city and try the feedback effects. */
function mountDevPanel(startAlt: number): void {
  const zoneName = (m: number): string =>
    m < ZONE.sewerTop ? 'csatorna'
      : m < ZONE.bridge - 20 ? 'Zaun'
        : m < ZONE.bridge + 40 ? 'a híd'
          : m < ZONE.piltoverTop ? 'Piltover'
            : m < ZONE.starsFrom ? 'felhők'
              : 'csillagok';

  const panel = document.createElement('div');
  panel.className = 'dev';
  panel.innerHTML = `
    <label><span class="tag">DEV</span><input id="dev-alt" type="range" min="0" max="2500" step="10" value="0"><span id="dev-zone">csatorna</span></label>
    <div class="row">
      <button data-band="perfect">perfect</button>
      <button data-band="good">good</button>
      <button data-band="ok">ok</button>
      <button data-band="bad">bad</button>
      <button id="dev-ship">Hajó: pixelesített</button>
      <button id="dev-reset">Vissza le</button>
    </div>`;
  document.body.appendChild(panel);

  const slider = panel.querySelector<HTMLInputElement>('#dev-alt')!;
  const zoneLabel = panel.querySelector<HTMLElement>('#dev-zone')!;
  const setAlt = (m: number) => {
    slider.value = String(m);
    zoneLabel.textContent = zoneName(m);
    scene.setTarget(m);
  };

  slider.value = String(startAlt);
  zoneLabel.textContent = zoneName(startAlt);
  slider.addEventListener('input', () => setAlt(Number(slider.value)));
  panel.querySelectorAll<HTMLButtonElement>('[data-band]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const band = btn.dataset.band as Band;
      setAlt(Math.max(0, Number(slider.value) + CLIMB[band]));
      scene.feedback(band);
    });
  });

  let original = false;
  const shipBtn = panel.querySelector<HTMLButtonElement>('#dev-ship')!;
  shipBtn.addEventListener('click', () => {
    original = !original;
    scene.setShipStyle(original ? 'original' : 'pixel');
    shipBtn.textContent = `Hajó: ${original ? 'eredeti' : 'pixelesített'}`;
  });
  panel.querySelector('#dev-reset')!.addEventListener('click', () => setAlt(0));
}
