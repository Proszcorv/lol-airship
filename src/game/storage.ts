import type { Answer } from '../puzzles/rounds';
import { addDays } from './daily';

const PREFIX = 'leghajo:';

/** Today's progress, so a reload can neither replay nor skip a round. */
export interface DailySave {
  day: string;
  answers: Answer[];
  /** Index of the round last shown; if it has no answer yet, a reload counts it as timed out. */
  started: number;
}

export interface Stats {
  lastDay: string | null;
  streak: number;
  bestStreak: number;
  played: number;
  bestAltitude: number;
  endlessBest: number;
  /** Longest endless run, in seconds. */
  endlessBestTime: number;
}

const EMPTY_STATS: Stats = { lastDay: null, streak: 0, bestStreak: 0, played: 0, bestAltitude: 0, endlessBest: 0, endlessBestTime: 0 };

/** localStorage may be missing or blocked (private mode, file://); then nothing is kept. */
function read<T>(key: string): T | null {
  try {
    const s = localStorage.getItem(PREFIX + key);
    return s ? (JSON.parse(s) as T) : null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // storage unavailable or full: the game still works, it just forgets
  }
}

export function loadDaily(day: string): DailySave {
  const s = read<DailySave>(`daily:${day}`);
  return s && s.day === day && Array.isArray(s.answers) ? s : { day, answers: [], started: -1 };
}

export function saveDaily(s: DailySave): void {
  write(`daily:${s.day}`, s);
}

export function clearDaily(day: string): void {
  try {
    localStorage.removeItem(`${PREFIX}daily:${day}`);
  } catch {
    // ignore
  }
}

export function loadStats(): Stats {
  return { ...EMPTY_STATS, ...read<Partial<Stats>>('stats') };
}

export function saveStats(s: Stats): void {
  write('stats', s);
}

/** Stats after finishing `day`'s puzzle; finishing the same day twice changes nothing. */
export function recordDaily(s: Stats, day: string, altitude: number): Stats {
  if (s.lastDay === day) return s;
  const streak = s.lastDay === addDays(day, -1) ? s.streak + 1 : 1;
  return {
    ...s,
    lastDay: day,
    streak,
    bestStreak: Math.max(s.bestStreak, streak),
    played: s.played + 1,
    bestAltitude: Math.max(s.bestAltitude, altitude),
  };
}
