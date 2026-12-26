import { ListeningStats, PodcastListeningStat } from '../types';

export const EMPTY_LISTENING_STATS: ListeningStats = {
  totalRealSeconds: 0,
  totalMediaSeconds: 0,
  totalTimeSavedSeconds: 0,
  episodesCompleted: 0,
  dailySeconds: {},
  byPodcast: {},
};

const MAX_DAILY_HISTORY_DAYS = 365;
const WEEKDAY_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DAY_MS = 24 * 60 * 60 * 1000;

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function dateKeyToUtcDayNumber(dateKey: string): number | null {
  const match = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  return Math.floor(utcMs / DAY_MS);
}

function shiftDateKey(dateKey: string, offsetDays: number): string | null {
  const dayNum = dateKeyToUtcDayNumber(dateKey);
  if (dayNum === null) return null;
  const shifted = new Date((dayNum + offsetDays) * DAY_MS);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface ListeningDelta {
  realSeconds: number;
  mediaSeconds: number;
  timeSavedSeconds: number;
}

export function computeListeningDelta(
  wallDeltaSec: number,
  mediaDeltaSec: number,
  playbackRate: number
): ListeningDelta | null {
  if (!isFinite(wallDeltaSec) || !isFinite(mediaDeltaSec) || !isFinite(playbackRate)) {
    return null;
  }
  if (wallDeltaSec <= 0 || wallDeltaSec > 5 || mediaDeltaSec <= 0) {
    return null;
  }
  const safeRate = Math.max(playbackRate, 0.5);
  const maxExpectedMedia = wallDeltaSec * safeRate * 1.5 + 1;
  if (mediaDeltaSec > maxExpectedMedia) {
    return null;
  }

  return {
    realSeconds: wallDeltaSec,
    mediaSeconds: mediaDeltaSec,
    timeSavedSeconds: Math.max(0, mediaDeltaSec - wallDeltaSec),
  };
}

export interface ListeningSessionInput {
  podcastId: number;
  podcastName: string;
  podcastArtwork: string;
  realSeconds: number;
  mediaSeconds: number;
  dateKey: string;
}

export function normalizeListeningStats(raw?: Partial<ListeningStats> | null): ListeningStats {
  if (!raw || typeof raw !== 'object') {
    return { ...EMPTY_LISTENING_STATS, dailySeconds: {}, byPodcast: {} };
  }
  return {
    totalRealSeconds: typeof raw.totalRealSeconds === 'number' && isFinite(raw.totalRealSeconds) ? raw.totalRealSeconds : 0,
    totalMediaSeconds: typeof raw.totalMediaSeconds === 'number' && isFinite(raw.totalMediaSeconds) ? raw.totalMediaSeconds : 0,
    totalTimeSavedSeconds: typeof raw.totalTimeSavedSeconds === 'number' && isFinite(raw.totalTimeSavedSeconds) ? raw.totalTimeSavedSeconds : 0,
    episodesCompleted: typeof raw.episodesCompleted === 'number' && isFinite(raw.episodesCompleted) ? raw.episodesCompleted : 0,
    dailySeconds: raw.dailySeconds && typeof raw.dailySeconds === 'object' ? { ...raw.dailySeconds } : {},
    byPodcast: raw.byPodcast && typeof raw.byPodcast === 'object' ? { ...raw.byPodcast } : {},
  };
}

export function mergeListeningSession(
  current: ListeningStats,
  session: ListeningSessionInput
): ListeningStats {
  if (
    !isFinite(session.realSeconds) ||
    !isFinite(session.mediaSeconds) ||
    session.realSeconds <= 0 ||
    session.mediaSeconds <= 0
  ) {
    return current;
  }

  const timeSaved = Math.max(0, session.mediaSeconds - session.realSeconds);
  const nextDaily: Record<string, number> = {
    ...current.dailySeconds,
    [session.dateKey]: (current.dailySeconds[session.dateKey] || 0) + session.realSeconds,
  };

  const sortedKeys = Object.keys(nextDaily).sort();
  if (sortedKeys.length > MAX_DAILY_HISTORY_DAYS) {
    const kept = sortedKeys.slice(sortedKeys.length - MAX_DAILY_HISTORY_DAYS);
    const trimmed: Record<string, number> = {};
    for (const key of kept) {
      trimmed[key] = nextDaily[key];
    }
    for (const key of Object.keys(nextDaily)) {
      if (!(key in trimmed)) delete nextDaily[key];
    }
  }

  const existingPod = current.byPodcast[session.podcastId];
  const updatedPod: PodcastListeningStat = {
    podcastId: session.podcastId,
    podcastName: session.podcastName || existingPod?.podcastName || 'Podcast',
    podcastArtwork: session.podcastArtwork || existingPod?.podcastArtwork || '/icon-512.png',
    realSeconds: (existingPod?.realSeconds || 0) + session.realSeconds,
    mediaSeconds: (existingPod?.mediaSeconds || 0) + session.mediaSeconds,
    episodesFinished: existingPod?.episodesFinished || 0,
  };

  return {
    totalRealSeconds: current.totalRealSeconds + session.realSeconds,
    totalMediaSeconds: current.totalMediaSeconds + session.mediaSeconds,
    totalTimeSavedSeconds: current.totalTimeSavedSeconds + timeSaved,
    episodesCompleted: current.episodesCompleted,
    dailySeconds: nextDaily,
    byPodcast: {
      ...current.byPodcast,
      [session.podcastId]: updatedPod,
    },
  };
}

export function recordCompletedEpisodeStat(
  current: ListeningStats,
  episode?: { podcastId: number; podcastName: string; podcastArtwork: string }
): ListeningStats {
  const nextByPodcast = { ...current.byPodcast };
  if (episode && isFinite(episode.podcastId)) {
    const existing = nextByPodcast[episode.podcastId];
    nextByPodcast[episode.podcastId] = {
      podcastId: episode.podcastId,
      podcastName: episode.podcastName || existing?.podcastName || 'Podcast',
      podcastArtwork: episode.podcastArtwork || existing?.podcastArtwork || '/icon-512.png',
      realSeconds: existing?.realSeconds || 0,
      mediaSeconds: existing?.mediaSeconds || 0,
      episodesFinished: (existing?.episodesFinished || 0) + 1,
    };
  }

  return {
    ...current,
    episodesCompleted: current.episodesCompleted + 1,
    byPodcast: nextByPodcast,
  };
}

export function calculateStreaks(
  dailySeconds: Record<string, number>,
  todayKey: string = getLocalDateKey(),
  minSecondsPerDay = 60
): { currentStreak: number; longestStreak: number } {
  const activeDayNumbers = Object.entries(dailySeconds)
    .filter(([, secs]) => typeof secs === 'number' && secs >= minSecondsPerDay)
    .map(([key]) => dateKeyToUtcDayNumber(key))
    .filter((n): n is number => n !== null)
    .sort((a, b) => a - b);

  if (activeDayNumbers.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  // Deduplicate just in case
  const uniqueDays = Array.from(new Set(activeDayNumbers));
  let longestStreak = 1;
  let run = 1;
  for (let i = 1; i < uniqueDays.length; i++) {
    if (uniqueDays[i] === uniqueDays[i - 1] + 1) {
      run++;
      if (run > longestStreak) longestStreak = run;
    } else {
      run = 1;
    }
  }

  const todayNum = dateKeyToUtcDayNumber(todayKey);
  if (todayNum === null) {
    return { currentStreak: 0, longestStreak };
  }

  const activeSet = new Set(uniqueDays);
  let anchor: number | null = null;
  if (activeSet.has(todayNum)) {
    anchor = todayNum;
  } else if (activeSet.has(todayNum - 1)) {
    anchor = todayNum - 1;
  }

  if (anchor === null) {
    return { currentStreak: 0, longestStreak };
  }

  let currentStreak = 0;
  let cursor = anchor;
  while (activeSet.has(cursor)) {
    currentStreak++;
    cursor--;
  }

  return { currentStreak, longestStreak };
}

export interface DayActivity {
  dateKey: string;
  label: string;
  minutes: number;
  isToday: boolean;
}

export function getLast7DaysActivity(
  dailySeconds: Record<string, number>,
  now: Date = new Date()
): DayActivity[] {
  const todayKey = getLocalDateKey(now);
  const result: DayActivity[] = [];

  for (let offset = -6; offset <= 0; offset++) {
    const key = shiftDateKey(todayKey, offset);
    if (!key) continue;
    const dayNum = dateKeyToUtcDayNumber(key);
    const weekdayIdx = dayNum !== null ? new Date(dayNum * DAY_MS).getUTCDay() : 0;
    const isToday = offset === 0;
    result.push({
      dateKey: key,
      label: isToday ? 'Hoje' : WEEKDAY_LABELS[weekdayIdx],
      minutes: Math.round((dailySeconds[key] || 0) / 60),
      isToday,
    });
  }

  return result;
}

export function getTopPodcasts(
  byPodcast: Record<number, PodcastListeningStat>,
  limit = 5
): PodcastListeningStat[] {
  return Object.values(byPodcast)
    .filter((p) => p.realSeconds > 0 || p.episodesFinished > 0)
    .sort((a, b) => b.realSeconds - a.realSeconds || b.episodesFinished - a.episodesFinished)
    .slice(0, limit);
}

export function formatListeningTotal(totalSeconds: number): string {
  if (!isFinite(totalSeconds) || totalSeconds <= 0) return '0 min';
  if (totalSeconds < 60) return '< 1 min';
  if (totalSeconds < 3600) return `${Math.round(totalSeconds / 60)} min`;

  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.round((totalSeconds % 3600) / 60);

  if (totalSeconds >= 360000) {
    return `${hours}h`;
  }
  if (mins === 60) {
    return `${hours + 1}h`;
  }
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}
