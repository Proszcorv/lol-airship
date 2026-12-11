import './style.css';
import { dayNumber, seedFor, todayKey } from './game/daily';
import { BANDS, CLIMB } from './game/scoring';
import { DAILY_ROUNDS, ENDLESS_START, Game } from './game/state';
import { clearDaily, loadDaily, loadStats, recordDaily, saveDaily, saveStats } from './game/storage';
import type { Band } from './game/types';
import { TIME_LIMIT, type Answer } from './puzzles/rounds';
import { mulberry32 } from './render/random';
import { Scene } from './render/scene';
import { RoundCard } from './ui/card';
import { EndScreen } from './ui/end';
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
const fmt = new Intl.NumberFormat('en-US');
let shownAlt = -1;

const scene = new Scene(canvas, {
  reducedMotion,
  onAltitude: (m) => {
    const r = Math.max(0, Math.round(m));
    if (r !== shownAlt) {
      shownAlt = r;
      hudAlt.textContent = `${fmt.format(r)} m`;
    }
  },
});
scene.start();

// ---------------------------------------------------------------- the game

const hudRound = document.getElementById('hud-round') as HTMLElement;
const hudLabel = document.getElementById('hud-label') as HTMLElement;
const card = new RoundCard(wrap);
const end = new EndScreen(wrap);
const params = new URLSearchParams(location.search);
/** Dev only: ?day=YYYY-MM-DD plays another day's puzzle. */
const devDay = import.meta.env.DEV ? params.get('day') : null;
const today = devDay ?? todayKey();

/**
 * Play rounds until the game is done. `onAnswered` runs after each answer
 * (before the result shows), `onDone` when the last result is dismissed.
 */
function playRounds(game: Game, hooks: { onShow?: () => void; onAnswered?: (a: Answer) => void; onDone: () => void }): void {
  const play = () => {
    const round = game.current;
    const label = game.endless ? `Round ${game.index + 1}` : `${game.index + 1}/${game.total}`;
    hudRound.textContent = label;
    hooks.onShow?.();
    card.ask(round, label, TIME_LIMIT[round.kind], (a) => {
      const out = game.answer(a);
      hooks.onAnswered?.(a);
      scene.setTarget(game.altitude);
      scene.feedback(out.band);
      card.result(round, out, game.done ? 'Results →' : 'Next round →', () => {
        if (game.done) {
          card.hide();
          hooks.onDone();
        } else {
          game.next();
          play();
        }
      });
    });
  };
  play();
}

function startDaily(): void {
  end.hide();
  hudLabel.textContent = `#${dayNumber(today)}`;
  const game = new Game(mulberry32(seedFor(today)), { total: DAILY_ROUNDS });
  let save = loadDaily(today);

  // Replay what was already answered today. A round that was shown but not
  // answered (the page was reloaded mid-round) counts as out of time.
  try {
    for (const a of save.answers) {
      game.answer(a);
      if (!game.done) game.next();
    }
    // In dev, every code save reloads the page, so only punish with ?strict.
    const punishReload = !import.meta.env.DEV || params.has('strict');
    if (punishReload && !game.done && save.started === save.answers.length) {
      game.answer(null);
      save.answers.push(null);
      saveDaily(save);
      if (!game.done) game.next();
    }
  } catch {
    // unreadable save (e.g. the data changed): start the day over
    save = { day: today, answers: [], started: -1 };
    saveDaily(save);
    return startDaily();
  }

  scene.jumpTo(game.altitude);
  const finish = (fresh: boolean) => {
    let stats = loadStats();
    if (fresh) {
      stats = recordDaily(stats, today, game.altitude);
      saveStats(stats);
    }
    hudRound.textContent = 'end';
    end.daily({ day: dayNumber(today), altitude: game.altitude, bands: game.bands, stats, onEndless: startEndless });
  };
  if (game.done) return finish(false);

  playRounds(game, {
    onShow: () => {
      save.started = game.index;
      saveDaily(save);
    },
    onAnswered: (a) => {
      save.answers.push(a);
      saveDaily(save);
    },
    onDone: () => finish(true),
  });
}

function startEndless(): void {
  end.hide();
  hudLabel.textContent = 'endless';
  const game = new Game(mulberry32(Math.floor(Math.random() * 2 ** 31)), { total: Infinity, startAltitude: ENDLESS_START });
  scene.setTarget(ENDLESS_START);
  playRounds(game, {
    onDone: () => {
      const stats = loadStats();
      const newBest = game.peak > stats.endlessBest;
      if (newBest) saveStats({ ...stats, endlessBest: game.peak });
      hudRound.textContent = 'end';
      end.endless({
        rounds: game.bands.length,
        peak: game.peak,
        best: Math.max(stats.endlessBest, game.peak),
        newBest,
        onAgain: startEndless,
        onDaily: startDaily,
      });
    },
  });
}

if (import.meta.env.DEV) {
  // ?alt=1200 jumps straight to an altitude (handy for screenshots).
  const alt = Number(params.get('alt'));
  mountDevPanel(alt > 0 ? alt : 0);
  // ?nocard shows the scene alone; ?endless starts in endless mode
  if (params.has('nocard')) {
    if (alt > 0) scene.jumpTo(alt);
  } else if (params.has('endless')) {
    startEndless();
  } else {
    startDaily();
  }
} else {
  startDaily();
}

/** Dev-only controls to fly through the city and try the feedback effects. */
function mountDevPanel(startAlt: number): void {
  const zoneName = (m: number): string =>
    m < ZONE.sewerTop ? 'sewer'
      : m < ZONE.bridge - 20 ? 'Zaun'
        : m < ZONE.bridge + 40 ? 'the dam'
          : m < ZONE.piltoverTop ? 'Piltover'
            : m < ZONE.starsFrom ? 'clouds'
              : 'stars';

  const panel = document.createElement('div');
  panel.className = 'dev';
  panel.innerHTML = `
    <label><span class="tag">DEV</span><input id="dev-alt" type="range" min="0" max="2500" step="10" value="0"><span id="dev-zone">sewer</span></label>
    <div class="row">
      ${BANDS.map((b) => `<button data-band="${b}">${b}</button>`).join('')}
      <button id="dev-ship">Ship: pixel</button>
      <button id="dev-reset">Back down</button>
      <button id="dev-clear">Clear daily</button>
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
    shipBtn.textContent = `Ship: ${original ? 'original' : 'pixel'}`;
  });
  panel.querySelector('#dev-reset')!.addEventListener('click', () => setAlt(0));
  panel.querySelector('#dev-clear')!.addEventListener('click', () => {
    clearDaily(today);
    location.reload();
  });
}
