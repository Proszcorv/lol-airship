import './style.css';
import { CLIMB } from './game/scoring';
import type { Band } from './game/types';
import { Scene } from './render/scene';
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

if (import.meta.env.DEV) {
  // ?alt=1200 jumps straight to an altitude (handy for screenshots).
  const alt = Number(new URLSearchParams(location.search).get('alt'));
  if (alt > 0) scene.jumpTo(alt);
  mountDevPanel(alt > 0 ? alt : 0);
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
