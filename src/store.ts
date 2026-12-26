import { create } from 'zustand';
import { Episode, Podcast, DownloadedEpisode, ListeningStats } from './types';
import { get, set } from 'idb-keyval';
import {
  EMPTY_LISTENING_STATS,
  getLocalDateKey,
  mergeListeningSession,
  normalizeListeningStats,
  recordCompletedEpisodeStat,
} from './services/stats';

const MAX_SAVED_PROGRESS = 300;
const MAX_FINISHED_AT = 500;

/** Keeps only the last `max` entries of a record (by insertion/update order). */
function trimRecord<T>(rec: Record<string, T>, max: number): Record<string, T> {
  const entries = Object.entries(rec);
  if (entries.length <= max) return rec;
  return Object.fromEntries(entries.slice(entries.length - max));
}

interface PlayerState {
  currentEpisode: Episode | null;
  isPlaying: boolean;
  progress: number;
  duration: number;
  playbackRate: number;
  volume: number;
  subscriptions: Podcast[];
  listenedPodcasts: Podcast[];
  downloads: DownloadedEpisode[];
  history: Episode[];
  queue: Episode[];
  savedProgress: Record<string, number>;
  sleepTimer: number | null; // minutes remaining or timestamp
  theme: string;
  podcastLastViewed: Record<number, number>;
  podcastLatestEpisode: Record<number, number>;
  settings: {
    autoDownload: boolean;
    autoDelete: boolean;
    skipForward: number;
    skipBackward: number;
  };
  finishedAt: Record<string, number>;
  listeningStats: ListeningStats;
  
  setCurrentEpisode: (episode: Episode | null) => Promise<void>;
  playEpisodeAtTime: (episode: Episode, startTime: number) => Promise<void>;
  setIsPlaying: (isPlaying: boolean) => void;
  setProgress: (progress: number) => void;
  setDuration: (duration: number) => void;
  setPlaybackRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  setSleepTimer: (minutes: number | null) => void;
  setTheme: (theme: string) => void;
  loadTheme: () => Promise<void>;
  
  subscribe: (podcast: Podcast) => Promise<void>;
  unsubscribe: (podcastId: number) => Promise<void>;
  loadSubscriptions: () => Promise<void>;
  clearSubscriptions: () => Promise<void>;
  
  addListenedPodcast: (podcast: Podcast) => Promise<void>;
  loadListenedPodcasts: () => Promise<void>;
  
  addDownload: (episode: DownloadedEpisode) => Promise<void>;
  removeDownload: (episodeId: string) => Promise<void>;
  loadDownloads: () => Promise<void>;
  clearDownloads: () => Promise<void>;

  addToHistory: (episode: Episode) => Promise<void>;
  clearHistory: () => Promise<void>;
  loadHistory: () => Promise<void>;

  addToQueue: (episode: Episode) => Promise<void>;
  addMultipleToQueue: (episodes: Episode[]) => Promise<number>;
  removeFromQueue: (episodeId: string) => Promise<void>;
  clearQueue: () => Promise<void>;
  playNext: () => Promise<void>;
  reorderQueue: (startIndex: number, endIndex: number) => Promise<void>;
  loadQueue: () => Promise<void>;

  saveEpisodeProgress: (episodeId: string, progress: number) => Promise<void>;
  loadSavedProgress: () => Promise<void>;

  setPodcastLastViewed: (podcastId: number, timestamp: number) => Promise<void>;
  setPodcastLatestEpisode: (podcastId: number, timestamp: number) => Promise<void>;
  loadPodcastTimestamps: () => Promise<void>;
  loadCurrentEpisode: () => Promise<void>;
  updateSettings: (settings: Partial<PlayerState['settings']>) => Promise<void>;
  loadSettings: () => Promise<void>;
  markEpisodeFinished: (episodeId: string, episode?: Episode) => Promise<void>;
  markMultipleEpisodesFinished: (episodeIds: string[]) => Promise<void>;
  toggleEpisodeFinished: (episodeId: string) => Promise<void>;
  loadFinishedAt: () => Promise<void>;

  loadListeningStats: () => Promise<void>;
  recordListeningSession: (session: {
    podcastId: number;
    podcastName: string;
    podcastArtwork: string;
    realSeconds: number;
    mediaSeconds: number;
  }) => Promise<void>;
  clearListeningStats: () => Promise<void>;
}

export const useStore = create<PlayerState>((setStore, getStore) => ({
  currentEpisode: null,
  isPlaying: false,
  progress: 0,
  duration: 0,
  playbackRate: 1,
  volume: 1,
  subscriptions: [],
  listenedPodcasts: [],
  downloads: [],
  history: [],
  queue: [],
  savedProgress: {},
  sleepTimer: null,
  theme: 'default',
  podcastLastViewed: {},
  podcastLatestEpisode: {},
  settings: {
    autoDownload: false,
    autoDelete: false,
    skipForward: 30,
    skipBackward: 15
  },
  finishedAt: {},
  listeningStats: { ...EMPTY_LISTENING_STATS, dailySeconds: {}, byPodcast: {} },

  setCurrentEpisode: async (episode) => {
    await set('currentEpisode', episode);
    setStore({ currentEpisode: episode });
  },
  playEpisodeAtTime: async (episode, startTime) => {
    const safeStart = isFinite(startTime) && startTime > 0 ? Math.floor(startTime) : 0;
    const currentProgress = getStore().savedProgress;
    const { [episode.id]: _oldProg, ...restProg } = currentProgress;
    const updatedProgress = safeStart > 0
      ? trimRecord({ ...restProg, [episode.id]: safeStart }, MAX_SAVED_PROGRESS)
      : restProg;
    await set('savedProgress', updatedProgress);

    const currentFinished = getStore().finishedAt;
    if (currentFinished[episode.id] !== undefined) {
      const { [episode.id]: _oldFin, ...restFin } = currentFinished;
      await set('finishedAt', restFin);
      setStore({ finishedAt: restFin });
    }

    await set('currentEpisode', episode);
    setStore({
      savedProgress: updatedProgress,
      currentEpisode: episode,
      progress: safeStart,
      isPlaying: true,
    });
  },
  setIsPlaying: (isPlaying) => setStore({ isPlaying }),
  setProgress: (progress) => setStore({ progress }),
  setDuration: (duration) => setStore({ duration }),
  setPlaybackRate: (playbackRate) => setStore({ playbackRate }),
  setVolume: (volume) => setStore({ volume }),
  setSleepTimer: (sleepTimer) => setStore({ sleepTimer }),
  setTheme: async (theme) => {
    await set('theme', theme);
    setStore({ theme });
  },
  loadTheme: async () => {
    const theme = await get<string>('theme') || 'default';
    setStore({ theme });
  },

  subscribe: async (podcast) => {
    const existing = getStore().subscriptions;
    if (existing.some(p => p.collectionId === podcast.collectionId)) return;
    const subs = [...existing, podcast];
    await set('subscriptions', subs);
    setStore({ subscriptions: subs });
    
    // Set initial last viewed to now so we don't show a dot immediately
    const currentLastViewed = getStore().podcastLastViewed;
    const updatedLastViewed = { ...currentLastViewed, [podcast.collectionId]: Date.now() };
    await set('podcastLastViewed', updatedLastViewed);
    setStore({ podcastLastViewed: updatedLastViewed });
  },
  
  unsubscribe: async (podcastId) => {
    const subs = getStore().subscriptions.filter(p => p.collectionId !== podcastId);
    await set('subscriptions', subs);
    setStore({ subscriptions: subs });
  },
  
  loadSubscriptions: async () => {
    const subs = await get<Podcast[]>('subscriptions') || [];
    setStore({ subscriptions: subs });
  },

  clearSubscriptions: async () => {
    await set('subscriptions', []);
    setStore({ subscriptions: [] });
  },

  addListenedPodcast: async (podcast) => {
    const current = getStore().listenedPodcasts;
    // Remove if already exists to move it to the top
    const filtered = current.filter(p => p.collectionId !== podcast.collectionId);
    const updated = [podcast, ...filtered].slice(0, 50); // Keep last 50
    await set('listenedPodcasts', updated);
    setStore({ listenedPodcasts: updated });
  },

  loadListenedPodcasts: async () => {
    const listened = await get<Podcast[]>('listenedPodcasts') || [];
    setStore({ listenedPodcasts: listened });
  },

  addDownload: async (episode) => {
    const filtered = getStore().downloads.filter(d => d.id !== episode.id);
    const dls = [...filtered, episode];
    await set('downloads', dls);
    setStore({ downloads: dls });
  },

  removeDownload: async (episodeId) => {
    const dls = getStore().downloads.filter(d => d.id !== episodeId);
    await set('downloads', dls);
    setStore({ downloads: dls });
  },

  loadDownloads: async () => {
    const dls = await get<DownloadedEpisode[]>('downloads') || [];
    setStore({ downloads: dls });
  },

  clearDownloads: async () => {
    await set('downloads', []);
    setStore({ downloads: [] });
  },

  addToHistory: async (episode) => {
    const current = getStore().history;
    const filtered = current.filter(e => e.id !== episode.id);
    const updated = [episode, ...filtered].slice(0, 100);
    await set('history', updated);
    setStore({ history: updated });
  },

  clearHistory: async () => {
    await set('history', []);
    setStore({ history: [] });
  },

  loadHistory: async () => {
    const history = await get<Episode[]>('history') || [];
    setStore({ history });
  },

  addToQueue: async (episode) => {
    const queue = [...getStore().queue, episode];
    await set('queue', queue);
    setStore({ queue });
  },

  addMultipleToQueue: async (episodes) => {
    const { queue: existingQueue, currentEpisode } = getStore();
    const existingIds = new Set(existingQueue.map(ep => ep.id));
    if (currentEpisode) existingIds.add(currentEpisode.id);

    const toAdd: Episode[] = [];
    for (const ep of episodes) {
      if (!existingIds.has(ep.id)) {
        existingIds.add(ep.id);
        toAdd.push(ep);
      }
    }
    if (toAdd.length === 0) return 0;

    const updated = [...existingQueue, ...toAdd];
    await set('queue', updated);
    setStore({ queue: updated });
    return toAdd.length;
  },

  removeFromQueue: async (episodeId) => {
    const queue = getStore().queue.filter(ep => ep.id !== episodeId);
    await set('queue', queue);
    setStore({ queue });
  },

  clearQueue: async () => {
    await set('queue', []);
    setStore({ queue: [] });
  },

  playNext: async () => {
    const { queue, setCurrentEpisode, setIsPlaying } = getStore();
    if (queue.length > 0) {
      const nextEpisode = queue[0];
      const remainingQueue = queue.slice(1);
      await set('queue', remainingQueue);
      setStore({ queue: remainingQueue });
      await setCurrentEpisode(nextEpisode);
      setIsPlaying(true);
    } else {
      await setCurrentEpisode(null);
      setIsPlaying(false);
    }
  },

  reorderQueue: async (startIndex, endIndex) => {
    const queue = [...getStore().queue];
    const [removed] = queue.splice(startIndex, 1);
    queue.splice(endIndex, 0, removed);
    await set('queue', queue);
    setStore({ queue });
  },

  loadQueue: async () => {
    const queue = await get<Episode[]>('queue') || [];
    setStore({ queue });
  },

  saveEpisodeProgress: async (episodeId, progress) => {
    const { [episodeId]: _removed, ...rest } = getStore().savedProgress;
    const updated = progress > 0
      ? trimRecord({ ...rest, [episodeId]: progress }, MAX_SAVED_PROGRESS)
      : rest;
    await set('savedProgress', updated);
    setStore({ savedProgress: updated });
  },

  loadSavedProgress: async () => {
    const progress = await get<Record<string, number>>('savedProgress') || {};
    setStore({ savedProgress: progress });
  },

  setPodcastLastViewed: async (podcastId, timestamp) => {
    const current = getStore().podcastLastViewed;
    const updated = { ...current, [podcastId]: timestamp };
    await set('podcastLastViewed', updated);
    setStore({ podcastLastViewed: updated });
  },

  setPodcastLatestEpisode: async (podcastId, timestamp) => {
    const current = getStore().podcastLatestEpisode;
    const updated = { ...current, [podcastId]: timestamp };
    await set('podcastLatestEpisode', updated);
    setStore({ podcastLatestEpisode: updated });
  },

  loadPodcastTimestamps: async () => {
    const lastViewed = await get<Record<number, number>>('podcastLastViewed') || {};
    const latestEpisode = await get<Record<number, number>>('podcastLatestEpisode') || {};
    setStore({ podcastLastViewed: lastViewed, podcastLatestEpisode: latestEpisode });
  },

  loadCurrentEpisode: async () => {
    const episode = await get<Episode>('currentEpisode') || null;
    setStore({ currentEpisode: episode });
  },

  updateSettings: async (newSettings) => {
    const current = getStore().settings;
    const updated = { ...current, ...newSettings };
    await set('settings', updated);
    setStore({ settings: updated });
  },

  loadSettings: async () => {
    const settings = await get<PlayerState['settings']>('settings') || {
      autoDownload: false,
      autoDelete: false,
      skipForward: 30,
      skipBackward: 15
    };
    if (settings.skipForward === undefined) settings.skipForward = 30;
    if (settings.skipBackward === undefined) settings.skipBackward = 15;
    setStore({ settings });
  },

  markEpisodeFinished: async (episodeId, episode) => {
    const wasAlreadyFinished = getStore().finishedAt[episodeId] !== undefined;
    const { [episodeId]: _removed, ...rest } = getStore().finishedAt;
    const updated = trimRecord({ ...rest, [episodeId]: Date.now() }, MAX_FINISHED_AT);
    await set('finishedAt', updated);
    setStore({ finishedAt: updated });

    if (!wasAlreadyFinished) {
      const nextStats = recordCompletedEpisodeStat(getStore().listeningStats, episode);
      await set('listeningStats', nextStats);
      setStore({ listeningStats: nextStats });
    }
  },

  markMultipleEpisodesFinished: async (episodeIds) => {
    if (episodeIds.length === 0) return;
    const now = Date.now();
    const nextFinished: Record<string, number> = { ...getStore().finishedAt };
    const nextProgress: Record<string, number> = { ...getStore().savedProgress };
    let progressChanged = false;

    for (const id of episodeIds) {
      delete nextFinished[id];
      nextFinished[id] = now;
      if (id in nextProgress) {
        delete nextProgress[id];
        progressChanged = true;
      }
    }

    const trimmedFinished = trimRecord(nextFinished, MAX_FINISHED_AT);
    await set('finishedAt', trimmedFinished);
    if (progressChanged) {
      await set('savedProgress', nextProgress);
      setStore({ finishedAt: trimmedFinished, savedProgress: nextProgress });
    } else {
      setStore({ finishedAt: trimmedFinished });
    }
  },

  toggleEpisodeFinished: async (episodeId) => {
    const currentFinished = getStore().finishedAt;
    if (currentFinished[episodeId] !== undefined) {
      const { [episodeId]: _removed, ...rest } = currentFinished;
      await set('finishedAt', rest);
      setStore({ finishedAt: rest });
    } else {
      const updated = trimRecord({ ...currentFinished, [episodeId]: Date.now() }, MAX_FINISHED_AT);
      await set('finishedAt', updated);
      setStore({ finishedAt: updated });
      await getStore().saveEpisodeProgress(episodeId, 0);
    }
  },

  loadFinishedAt: async () => {
    const finishedAt = await get<Record<string, number>>('finishedAt') || {};
    setStore({ finishedAt });
  },

  loadListeningStats: async () => {
    const raw = await get<Partial<ListeningStats>>('listeningStats');
    setStore({ listeningStats: normalizeListeningStats(raw) });
  },

  recordListeningSession: async (session) => {
    const nextStats = mergeListeningSession(getStore().listeningStats, {
      ...session,
      dateKey: getLocalDateKey(),
    });
    await set('listeningStats', nextStats);
    setStore({ listeningStats: nextStats });
  },

  clearListeningStats: async () => {
    const empty = { ...EMPTY_LISTENING_STATS, dailySeconds: {}, byPodcast: {} };
    await set('listeningStats', empty);
    setStore({ listeningStats: empty });
  }
}));
