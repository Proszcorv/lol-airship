import { px, screenX, screenY, type Cam } from './draw';
import { H, ZONE } from './world';

/**
 * The sewer dock the airship waits at before a run, and the little people of
 * Zaun and Piltover who walk up the gangway and board. All in world space
 * (near layer), so the dock scrolls away once the ship sets off.
 */

/** Pier surface altitude (m): level with the ship's hull. */
const PIER_ALT = -26;
/** Pier extent in world px; the ship's stern hangs just past its end. */
const PIER_X0 = -420;
const PIER_X1 = -44;
/** Where the gangway reaches the hull (world px, height above the pier in px). */
const GANGWAY_X = -12;
const GANGWAY_RISE = 9;

const C: Record<string, string> = {
  K: '#1a1716', S: '#e0b48c', s: '#a8734f', N: '#2a3352', G: '#d6a548', C: '#e8dcc0', B: '#3d6fa8',
  b: '#3f8f8a', W: '#f0ece0', Z: '#2f5a45', z: '#1f3a2e', P: '#e05aa8', T: '#3fd0c0', M: '#6a6e70',
  Y: '#c8ff60', O: '#6b4a2e', R: '#8a4a2a', V: '#5a3a7a', D: '#2a2622', H: '#4a3020',
};

interface Sprite {
  body: string[];
  leg: string;
  shoe: string;
  /** Long dresses have no visible legs. */
  dress?: string;
}

/** Five people of Zaun, five of Piltover; 5 px wide. */
const PEOPLE: Sprite[] = [
  // Piltover: gentleman in a top hat, lady in a bonnet, enforcer, scholar, merchant
  { body: ['.KKK.', '.KKK.', 'KKKKK', '.SSS.', '.SSS.', 'NNNNN', 'NGNNN', 'NNNNN'], leg: 'D', shoe: 'K' },
  { body: ['.CCC.', 'CCCCC', '.SSS.', '.SSS.', 'bbbbb', 'bWbbb', 'bbbbb'], leg: 'b', shoe: 'b', dress: 'b' },
  { body: ['.BBB.', 'BBBBB', '.SSS.', '.sSS.', 'BBBBB', 'BGBBB', 'BBBBB'], leg: 'N', shoe: 'K' },
  { body: ['.HHH.', '.SSS.', '.SSS.', 'CCCCC', 'CGCCC', 'CCCCC'], leg: 'N', shoe: 'K' },
  { body: ['.RRR.', 'RRRRR', '.sss.', '.sss.', 'GGGGG', 'GRGGG', 'GGGGG'], leg: 'D', shoe: 'K' },
  // Zaun: goggled tinkerer, punk, gas-mask worker, chem-baron's runner, street kid
  { body: ['.HHH.', 'HYHYH', '.sss.', '.sss.', 'ZZZZZ', 'zZZZz', 'ZZZZZ'], leg: 'D', shoe: 'K' },
  { body: ['..P..', '.PPP.', '.SSS.', '.SSS.', 'VVVVV', 'VKVVV', 'VVVVV'], leg: 'K', shoe: 'K' },
  { body: ['.OOO.', 'MMMMM', 'MYMYM', '.MMM.', 'OOOOO', 'OROOO', 'OOOOO'], leg: 'O', shoe: 'K' },
  { body: ['.TTT.', 'T.TT.', '.SSS.', '.SSS.', 'KKKKK', 'KTKKK', 'KKKKK'], leg: 'K', shoe: 'D' },
  { body: ['.HH..', '.sss.', '.sss.', 'zzzz.', 'zzzz.'], leg: 'D', shoe: 'K' },
];

function drawSprite(ctx: CanvasRenderingContext2D, s: Sprite, x: number, feetY: number, step: boolean, alpha: number): void {
  const rows = [...s.body];
  if (s.dress) rows.push(s.dress.repeat(5), step ? `${s.dress.repeat(4)}.` : `.${s.dress.repeat(4)}`);
  else rows.push(step ? `${s.leg}...${s.leg}` : `.${s.leg}.${s.leg}.`, step ? `${s.shoe}...${s.shoe}` : `.${s.shoe}.${s.shoe}.`);
  const top = Math.round(feetY) - rows.length;
  const left = Math.round(x) - 2;
  ctx.globalAlpha = alpha;
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = C[row[i]];
      if (c) px(ctx, left + i, top + j, 1, 1, c);
    }
  });
  ctx.globalAlpha = 1;
}

interface Walker {
  sprite: Sprite;
  /** World x of the feet. */
  x: number;
  /** Seconds until this one starts walking. */
  delay: number;
  /** 0 on the pier, 1 at the top of the gangway. */
  climb: number;
  fade: number;
}

const WALK_SPEED = 64; // px/s
const QUEUE_X = PIER_X1 - 95;

export class Dock {
  private walkers: Walker[] = [];
  private resolve: (() => void) | null = null;
  /** The gangway is lowered while the ship is moored. */
  gangway = true;
  /** Not drawn at all (dev shortcuts that skip the menu). */
  hidden = false;
  /** World x the dock is built around (it moves when the ship returns to it). */
  origin = 0;

  /** Send `count` people aboard; resolves once the last one is on the ship. */
  board(count: number, rand: () => number): Promise<void> {
    const order = [...PEOPLE].sort(() => rand() - 0.5).slice(0, count);
    this.walkers = order.map((sprite, i) => ({
      sprite,
      x: QUEUE_X - i * 9 - rand() * 4,
      delay: i * 0.2,
      climb: 0,
      fade: 1,
    }));
    return new Promise((r) => (this.resolve = r));
  }

  /** Skip the walk: everyone is aboard at once. */
  finishBoarding(): void {
    this.walkers = [];
    this.resolve?.();
    this.resolve = null;
  }

  update(dt: number): void {
    if (!this.walkers.length) return;
    for (const w of this.walkers) {
      if (w.delay > 0) {
        w.delay -= dt;
        continue;
      }
      if (w.x < PIER_X1) w.x += WALK_SPEED * dt;
      else if (w.climb < 1) {
        w.x += WALK_SPEED * 0.8 * dt;
        w.climb = Math.min(1, (w.x - PIER_X1) / (GANGWAY_X - PIER_X1));
      } else w.fade -= dt * 5;
    }
    this.walkers = this.walkers.filter((w) => w.fade > 0);
    if (!this.walkers.length) this.finishBoarding();
  }

  draw(ctx: CanvasRenderingContext2D, worldCam: Cam, t: number): void {
    if (this.hidden) return;
    const cam = { x: worldCam.x - this.origin, alt: worldCam.alt };
    const x0 = screenX(PIER_X0, cam);
    const x1 = screenX(PIER_X1, cam);
    if (x1 < -10) return;
    const y = Math.round(screenY(PIER_ALT, cam));
    if (y > H + 10 || y < -40) return;
    const sludgeY = screenY(ZONE.sludge, cam) + 4;

    // pilings down into the sludge
    for (let x = x1 - 4; x > x0; x -= 26) {
      px(ctx, x, y + 3, 3, sludgeY - y - 3, '#3a281a');
      px(ctx, x, y + 3, 1, sludgeY - y - 3, '#4e3824');
      px(ctx, x - 1, sludgeY - 6, 5, 2, '#24481f'); // slime line
    }
    // cross bracing
    for (let x = x1 - 4; x - 26 > x0; x -= 26) {
      for (let i = 0; i < 26; i++) px(ctx, x - i, y + 4 + Math.round((i / 26) * 12), 1, 1, '#2e2016');
    }
    // deck
    px(ctx, x0, y, x1 - x0, 3, '#5a3c24');
    px(ctx, x0, y, x1 - x0, 1, '#7a5434');
    for (let x = x1 - 6; x > x0; x -= 6) px(ctx, x, y + 1, 1, 2, '#3e2a1a');
    // back railing
    px(ctx, x0, y - 7, x1 - x0 - 2, 1, '#2c2620');
    for (let x = x1 - 3; x > x0; x -= 8) px(ctx, x, y - 7, 1, 7, '#2c2620');

    // cargo: crates and a glowing chem barrel
    const crate = (cx: number, w: number, h: number) => {
      const sx = screenX(cx, cam);
      px(ctx, sx, y - h, w, h, '#6b4a2e');
      px(ctx, sx, y - h, w, 1, '#8a6440');
      px(ctx, sx, y - h, 1, h, '#8a6440');
      for (let i = 1; i < Math.min(w, h) - 1; i++) px(ctx, sx + i, y - h + i, 1, 1, '#4e3420');
    };
    crate(-150, 8, 7);
    crate(-141, 6, 5);
    crate(-147, 5, 5 + 7 - 5);
    const bx = screenX(-120, cam);
    px(ctx, bx, y - 7, 5, 7, '#2f5a45');
    px(ctx, bx, y - 5, 5, 1, '#1f3a2e');
    px(ctx, bx + 1, y - 8, 3, 1, '#2f5a45');
    px(ctx, bx + 1, y - 3, 3, 1, `rgba(140,255,120,${(0.5 + 0.3 * Math.sin(t * 3)).toFixed(2)})`);
    // bollard with a mooring rope towards the ship
    const bo = screenX(-56, cam);
    px(ctx, bo, y - 3, 3, 3, '#2c2620');
    if (this.gangway) for (let i = 0; i < 30; i++) px(ctx, bo + 2 + i, y - 2 - Math.round(Math.sin((i / 30) * Math.PI) * -2) - Math.round(i * 0.25), 1, 1, '#8a7a5a');

    // lamp posts
    for (const lx of [-70, -230, -380]) {
      const sx = screenX(lx, cam);
      px(ctx, sx, y - 18, 1, 18, '#2c2620');
      px(ctx, sx - 1, y - 19, 3, 1, '#2c2620');
      const glow = 0.18 + 0.05 * Math.sin(t * 2.4 + lx);
      px(ctx, sx - 4, y - 23, 9, 8, `rgba(130,255,150,${glow.toFixed(3)})`);
      px(ctx, sx - 1, y - 21, 3, 3, '#9dffa8');
    }

    // gangway up to the hull
    if (this.gangway) {
      const gx0 = Math.round(x1);
      const gx1 = Math.round(screenX(GANGWAY_X, cam));
      for (let x = gx0; x <= gx1; x++) {
        const k = (x - gx0) / Math.max(1, gx1 - gx0);
        const gy = Math.round(y - k * GANGWAY_RISE);
        px(ctx, x, gy, 1, 2, '#7a5434');
        if ((x - gx0) % 3 === 0) px(ctx, x, gy - 4, 1, 4, '#4e3824');
      }
    }

    // people
    for (const w of this.walkers) {
      if (w.delay > 0 && w.x < PIER_X0) continue;
      const sx = screenX(w.x, cam);
      const feet = y - w.climb * GANGWAY_RISE;
      const moving = w.delay <= 0 && w.fade >= 1;
      drawSprite(ctx, w.sprite, sx, feet, moving && Math.floor(t * 7 + w.x) % 2 === 0, Math.max(0, Math.min(1, w.fade)));
    }
  }
}
