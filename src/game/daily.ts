/** The first daily puzzle (#1), in Budapest time. */
export const LAUNCH_DAY = '2026-12-11';
const TZ = 'Europe/Budapest';

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const timeFmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });

/** Today's date in Budapest as YYYY-MM-DD. */
export function todayKey(now = new Date()): string {
  return dayFmt.format(now);
}

const toUtc = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10)));

export function addDays(key: string, n: number): string {
  return new Date(toUtc(key) + n * 86_400_000).toISOString().slice(0, 10);
}

/** Puzzle number: #1 on launch day. */
export function dayNumber(key: string): number {
  return Math.round((toUtc(key) - toUtc(LAUNCH_DAY)) / 86_400_000) + 1;
}

/** 32-bit FNV-1a hash of the day, used as the PRNG seed. */
export function seedFor(key: string): number {
  let h = 0x811c9dc5;
  for (const ch of `leghajo:${key}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Milliseconds until the next Budapest midnight (off by an hour on DST change days). */
export function msUntilNextDay(now = new Date()): number {
  const [h, m, s] = timeFmt.format(now).split(':').map(Number);
  return ((24 * 60 - h * 60 - m) * 60 - s) * 1000 - now.getMilliseconds();
}
