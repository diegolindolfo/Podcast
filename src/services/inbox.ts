import { Episode, Podcast } from '../types';
import { parseRssEpisode } from '../utils';

export type InboxStatusFilter = 'unheard' | 'in_progress' | 'all';
export type InboxTimeframeFilter = '7d' | '30d' | 'all';

const DAY_MS = 24 * 60 * 60 * 1000;

export function extractInboxEpisodes(
  feedsByPodcast: { podcast: Podcast; items: any[] }[],
  maxPerPodcast = 10
): Episode[] {
  const seenIds = new Set<string>();
  const collected: Episode[] = [];

  for (const { podcast, items } of feedsByPodcast) {
    if (!Array.isArray(items) || items.length === 0) continue;

    let countForPodcast = 0;
    for (const item of items) {
      if (countForPodcast >= maxPerPodcast) break;
      const episode = parseRssEpisode(item, podcast);
      if (!episode.audioUrl) continue;
      countForPodcast++;
      if (seenIds.has(episode.id)) continue;
      seenIds.add(episode.id);
      collected.push(episode);
    }
  }

  collected.sort((a, b) => {
    const timeA = a.pubDate ? new Date(a.pubDate).getTime() : 0;
    const timeB = b.pubDate ? new Date(b.pubDate).getTime() : 0;
    const safeA = isNaN(timeA) ? 0 : timeA;
    const safeB = isNaN(timeB) ? 0 : timeB;
    return safeB - safeA;
  });

  return collected;
}

export interface FilterInboxOptions {
  status: InboxStatusFilter;
  timeframe: InboxTimeframeFilter;
  podcastId: number | 'all';
  savedProgress: Record<string, number>;
  finishedAt: Record<string, number>;
  now?: number;
}

export function filterInboxEpisodes(
  episodes: Episode[],
  options: FilterInboxOptions
): Episode[] {
  const { status, timeframe, podcastId, savedProgress, finishedAt } = options;
  const now = options.now ?? Date.now();
  const maxAgeMs =
    timeframe === '7d' ? 7 * DAY_MS : timeframe === '30d' ? 30 * DAY_MS : null;

  return episodes.filter((ep) => {
    if (podcastId !== 'all' && ep.podcastId !== podcastId) {
      return false;
    }

    const isFinished = finishedAt[ep.id] !== undefined;
    const progress = savedProgress[ep.id] || 0;

    if (status === 'unheard' && isFinished) {
      return false;
    }
    if (status === 'in_progress' && (isFinished || progress <= 0)) {
      return false;
    }

    if (maxAgeMs !== null) {
      if (!ep.pubDate) return false;
      const pubMs = new Date(ep.pubDate).getTime();
      if (isNaN(pubMs)) return false;
      if (now - pubMs > maxAgeMs) return false;
    }

    return true;
  });
}
