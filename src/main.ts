import './style.css';
import { addDays, dayNumber, seedFor, todayKey } from './game/daily';
import { BANDS, climbFor, nextCombo } from './game/scoring';
import { DAILY_ROUNDS, ENDLESS_START, Game, sinkRate } from './game/state';
import { clearDaily, loadDaily, loadStats, recordDaily, saveDaily, saveStats } from './game/storage';
import type { Band } from './game/types';
import { ENDLESS_TIME_LIMIT, TIME_LIMIT, type Answer } from './puzzles/rounds';
import { mulberry32 } from './render/random';
import { Scene } from './render/scene';
import { RoundCard } from './ui/card';
import { EndScreen } from './ui/end';
import { Menu } from './ui/menu';
import { popup } from './ui/popup';
import { H, MAX_W, MIN_W, SHIP_X, W, ZONE } from './render/world';

const wrap = document.getElementById('wrap') as HTMLDivElement;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const hudAlt = document.getElementById('hud-alt') as HTMLElement;

/** Room kept under the stage for the dev panel. */
const DEV_PANEL_H = import.meta.env.DEV ? 96 : 0;

/**
 * Fill the window: the stage is always 180 logical pixels tall and as wide
 * as the window's shape allows (320-480), so 16:9 and wider screens have no
 * bars. Only very wide or tall windows keep a border.
 */
function fit(): void {
  const availW = window.innerWidth;
  const availH = window.innerHeight - DEV_PANEL_H;
  let scale = availH / H;
  let w = availW / scale;
  if (w < MIN_W) {
    scale = availW / MIN_W;
    w = MIN_W;
  }
  scene.resize(Math.min(MAX_W, Math.floor(w)));
  wrap.style.width = `${Math.round(W * scale)}px`;
  wrap.style.height = `${Math.round(H * scale)}px`;
  wrap.style.setProperty('--px', `${scale}px`);
  wrap.style.setProperty('--ship-x', String(SHIP_X));
}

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
fit();
window.addEventListener('resize', fit);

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
      scene.feedback(out.band, out.combo);
      popup(wrap, out.band, out.climb, out.combo, a === null);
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
    end.daily({ day: dayNumber(today), altitude: game.altitude, bands: game.bands, stats, onEndless: () => backToDock(() => depart(true, startEndless)) });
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

/**
 * Endless: the ship takes off gently to its start height. From the first
 * answer on it keeps sinking (faster with every answer), questions follow
 * each other with no Next button, and it ends when the ship hits the bottom
 * and sinks into the sludge. The score is how long you lasted.
 */
function startEndless(): void {
  end.hide();
  hudLabel.textContent = 'endless';
  const game = new Game(mulberry32(Math.floor(Math.random() * 2 ** 31)), { total: Infinity, startAltitude: ENDLESS_START });
  scene.setTarget(ENDLESS_START, 0.7);
  let t0 = 0;
  let last = 0;
  let raf = 0;
  let over = false;

  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (game.drain(sinkRate(game.bands.length) * dt)) return lose(now);
    scene.setTarget(game.altitude, 3);
    raf = requestAnimationFrame(tick);
  };

  const lose = (now: number) => {
    if (over) return;
    over = true;
    cancelAnimationFrame(raf);
    card.hide();
    hudRound.textContent = 'end';
    scene.sinkAway();
    const seconds = t0 ? (now - t0) / 1000 : 0;
    const stats = loadStats();
    const newBest = seconds > stats.endlessBestTime;
    saveStats({ ...stats, endlessBest: Math.max(stats.endlessBest, game.peak), endlessBestTime: Math.max(stats.endlessBestTime, seconds) });
    setTimeout(() => {
      end.endless({
        seconds,
        answers: game.bands.length,
        peak: game.peak,
        bestSeconds: Math.max(stats.endlessBestTime, seconds),
        newBest,
        onAgain: () => backToDock(() => depart(true, startEndless)),
        onDaily: () => backToDock(openMenu),
      });
    }, reducedMotion ? 800 : 3200);
  };

  const ask = () => {
    const round = game.current;
    const label = `Round ${game.index + 1}`;
    hudRound.textContent = label;
    card.ask(round, label, ENDLESS_TIME_LIMIT[round.kind], (a) => {
      if (over) return;
      const out = game.answer(a);
      scene.setTarget(game.altitude, 3);
      scene.feedback(out.band, out.combo);
      popup(wrap, out.band, out.climb, out.combo, a === null);
      if (!t0) {
        t0 = last = performance.now();
        raf = requestAnimationFrame(tick);
      }
      if (game.done) return lose(performance.now());
      card.setRecap(round, out);
      game.next();
      ask();
    });
  };
  ask();
}

// ---------------------------------------------------------------- the dock

const menu = new Menu(wrap);

/** The title menu, with the airship moored at the sewer dock. */
function openMenu(): void {
  wrap.classList.add('at-dock');
  const save = loadDaily(today);
  const stats = loadStats();
  const daily = save.answers.length >= DAILY_ROUNDS ? 'done' : save.answers.length > 0 || save.started >= 0 ? 'going' : 'new';
  const streakAlive = stats.lastDay === today || stats.lastDay === addDays(today, -1);
  menu.show({
    day: dayNumber(today),
    daily,
    streak: streakAlive ? stats.streak : 0,
    endlessBest: stats.endlessBest,
    onDaily: () => depart(daily === 'new', startDaily),
    onEndless: () => depart(true, startEndless),
  });
}

/** Fade out, put the ship back at the sewer dock, fade in, then `then`. */
function backToDock(then: () => void): void {
  end.hide();
  card.hide();
  const veil = document.createElement('div');
  veil.className = 'veil';
  wrap.appendChild(veil);
  const ms = reducedMotion ? 150 : 450;
  requestAnimationFrame(() => veil.classList.add('on'));
  setTimeout(() => {
    scene.returnToDock();
    hudRound.textContent = '';
    veil.classList.remove('on');
    setTimeout(() => veil.remove(), ms);
    then();
  }, ms);
}

/**
 * Leave the dock: the passengers of Zaun and Piltover walk up the gangway
 * (a click or key skips that), the ship casts off, then the game starts.
 */
function depart(board: boolean, start: () => void): void {
  wrap.classList.remove('at-dock');
  if (!board) {
    scene.launch();
    start();
    return;
  }
  const skip = () => scene.dock.finishBoarding();
  wrap.addEventListener('pointerdown', skip);
  window.addEventListener('keydown', skip);
  scene.dock.board(6, Math.random).then(() => {
    wrap.removeEventListener('pointerdown', skip);
    window.removeEventListener('keydown', skip);
    scene.launch();
    setTimeout(start, reducedMotion ? 300 : 1300);
  });
}

if (import.meta.env.DEV) {
  // ?alt=1200 jumps straight to an altitude (handy for screenshots).
  const alt = Number(params.get('alt'));
  mountDevPanel(alt > 0 ? alt : 0);
  // ?nocard shows the scene alone; ?endless / ?daily skip the menu
  if (params.has('nocard')) {
    scene.cruiseNow();
    if (alt > 0) scene.jumpTo(alt);
  } else if (params.has('endless')) {
    scene.cruiseNow();
    startEndless();
  } else if (params.has('daily')) {
    scene.cruiseNow();
    startDaily();
  } else {
    openMenu();
  }
} else {
  openMenu();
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

  let devCombo = 0;
  slider.value = String(startAlt);
  zoneLabel.textContent = zoneName(startAlt);
  slider.addEventListener('input', () => setAlt(Number(slider.value)));
  panel.querySelectorAll<HTMLButtonElement>('[data-band]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const band = btn.dataset.band as Band;
      devCombo = nextCombo(devCombo, band);
      const climb = climbFor(band, devCombo);
      setAlt(Math.max(0, Number(slider.value) + climb));
      scene.feedback(band, devCombo);
      popup(wrap, band, climb, devCombo, false);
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
