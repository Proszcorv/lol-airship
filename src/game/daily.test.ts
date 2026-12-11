import { clock } from '../ui/end';
import { describe, expect, it } from 'vitest';
import { addDays, dayNumber, LAUNCH_DAY, msUntilNextDay, seedFor, todayKey } from './daily';
import { rankFor, shareText } from './rank';
import { recordDaily, type Stats } from './storage';

describe('daily seed', () => {
  it('uses the Budapest date', () => {
    // 23:30 UTC on 11 Dec is already 12 Dec in Budapest (UTC+1)
    expect(todayKey(new Date('2026-12-11T23:30:00Z'))).toBe('2026-12-12');
    expect(todayKey(new Date('2026-12-11T22:30:00Z'))).toBe('2026-12-11');
    // summer time (UTC+2)
    expect(todayKey(new Date('2027-07-01T22:30:00Z'))).toBe('2027-07-02');
  });

  it('numbers days from launch and steps over month ends', () => {
    expect(dayNumber(LAUNCH_DAY)).toBe(1);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayNumber('2027-01-01')).toBe(22);
  });

  it('gives each day its own stable seed', () => {
    expect(seedFor('2026-12-11')).toBe(seedFor('2026-12-11'));
    expect(seedFor('2026-12-11')).not.toBe(seedFor('2026-12-12'));
  });

  it('counts down to Budapest midnight', () => {
    expect(msUntilNextDay(new Date('2026-12-11T22:00:00Z'))).toBe(3_600_000);
  });
});

describe('stats', () => {
  const empty: Stats = { lastDay: null, streak: 0, bestStreak: 0, played: 0, bestAltitude: 0, endlessBest: 0, endlessBestTime: 0 };

  it('extends the streak on consecutive days and resets after a gap', () => {
    let s = recordDaily(empty, '2026-12-11', 900);
    s = recordDaily(s, '2026-12-12', 1200);
    expect(s).toMatchObject({ streak: 2, bestStreak: 2, played: 2, bestAltitude: 1200 });
    expect(recordDaily(s, '2026-12-12', 2000)).toBe(s);
    s = recordDaily(s, '2026-12-14', 100);
    expect(s).toMatchObject({ streak: 1, bestStreak: 2, played: 3 });
  });
});

describe('rank and share', () => {
  it('ranks by altitude', () => {
    expect(rankFor(0)).toBe('Stuck in the sewer');
    expect(rankFor(1000)).toBe('Out of the smog');
    expect(rankFor(2299)).toBe('Above Piltover');
    expect(rankFor(2300)).toBe('To the stars');
  });

  it('shares without spoilers', () => {
    const t = shareText(3, 1520, ['perfect', 'great', 'good', 'ok', 'bad', 'miss'], 'https://example.test/');
    expect(t.split('\n')).toEqual(['Smog to Stars #3 – 1,520 m', '🌟🟦🟨🟩🟫⬛', 'Out of the smog', 'https://example.test/']);
  });
});

describe('clock', () => {
  it('formats run times', () => {
    expect(clock(41)).toBe('0:41');
    expect(clock(125.7)).toBe('2:05');
    expect(clock(3725)).toBe('1:02:05');
  });
});
