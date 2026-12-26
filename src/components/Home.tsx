import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Podcast, Episode } from '../types';
import { getPodcastFeed } from '../services/api';
import { extractInboxEpisodes } from '../services/inbox';
import { Inbox } from './Inbox';
import { Play, Pause, RefreshCw, Compass, Inbox as InboxIcon, LayoutGrid } from 'lucide-react';
import { parseDurationToSeconds } from '../utils';
import { motion } from 'motion/react';
import { clsx } from 'clsx';

interface HomeProps {
  onSelectPodcast: (podcast: Podcast) => void;
  onExplore?: () => void;
}

export function Home({ onSelectPodcast, onExplore }: HomeProps) {
  const { 
    subscriptions, 
    podcastLastViewed, 
    podcastLatestEpisode,
    setPodcastLatestEpisode,
    setCurrentEpisode,
    setIsPlaying,
    currentEpisode,
    isPlaying,
    history,
    savedProgress,
    finishedAt
  } = useStore(useShallow((s) => ({
    subscriptions: s.subscriptions,
    podcastLastViewed: s.podcastLastViewed,
    podcastLatestEpisode: s.podcastLatestEpisode,
    setPodcastLatestEpisode: s.setPodcastLatestEpisode,
    setCurrentEpisode: s.setCurrentEpisode,
    setIsPlaying: s.setIsPlaying,
    currentEpisode: s.currentEpisode,
    isPlaying: s.isPlaying,
    history: s.history,
    savedProgress: s.savedProgress,
    finishedAt: s.finishedAt,
  })));

  const [inboxEpisodes, setInboxEpisodes] = useState<Episode[]>([]);
  const [loadingFeeds, setLoadingFeeds] = useState(false);
  const [activeView, setActiveView] = useState<'inbox' | 'subscriptions'>(
    subscriptions.length > 0 ? 'inbox' : 'subscriptions'
  );
  const hasAutoSelectedInboxRef = useRef(subscriptions.length > 0);

  // Switch automatically to inbox once subscriptions finish hydrating from IndexedDB
  useEffect(() => {
    if (subscriptions.length === 0) {
      setActiveView('subscriptions');
      hasAutoSelectedInboxRef.current = false;
    } else if (!hasAutoSelectedInboxRef.current) {
      setActiveView('inbox');
      hasAutoSelectedInboxRef.current = true;
    }
  }, [subscriptions.length]);

  const unheardCount = useMemo(
    () => inboxEpisodes.filter((ep) => finishedAt[ep.id] === undefined).length,
    [inboxEpisodes, finishedAt]
  );

  // Find a pending/in-progress episode
  let pendingEpisode: Episode | null = currentEpisode;
  
  if (!pendingEpisode && history && history.length > 0) {
    const partiallyListened = history.find(ep => {
      const isFinished = finishedAt && finishedAt[ep.id];
      const prog = savedProgress && savedProgress[ep.id];
      return !isFinished && prog && prog > 0;
    });
    if (partiallyListened) {
      pendingEpisode = partiallyListened;
    }
  }

  // Fallback to the first inbox episode if nothing is in progress
  if (!pendingEpisode && inboxEpisodes.length > 0) {
    pendingEpisode = inboxEpisodes[0];
  }

  const fetchLatest = useCallback(async () => {
    if (subscriptions.length === 0) {
      setInboxEpisodes([]);
      return;
    }

    setLoadingFeeds(true);
    try {
      const feedsByPodcast: { podcast: Podcast; items: any[] }[] = [];
      const BATCH_SIZE = 5;

      for (let i = 0; i < subscriptions.length; i += BATCH_SIZE) {
        const batch = subscriptions.slice(i, i + BATCH_SIZE);
        const batchResults = await Promise.all(
          batch.map(async (pod) => {
            try {
              const feed = await getPodcastFeed(pod.feedUrl);
              if (feed && Array.isArray(feed.items) && feed.items.length > 0) {
                const firstDate = feed.items[0]?.pubDate;
                if (firstDate) {
                  const ts = new Date(firstDate).getTime();
                  if (!isNaN(ts)) {
                    setPodcastLatestEpisode(pod.collectionId, ts);
                  }
                }
                return { podcast: pod, items: feed.items };
              }
            } catch {
              console.error('Failed to fetch feed for', pod.collectionName);
            }
            return null;
          })
        );

        for (const res of batchResults) {
          if (res) feedsByPodcast.push(res);
        }
      }

      setInboxEpisodes(extractInboxEpisodes(feedsByPodcast, 10));
    } catch (error) {
      console.error(error);
    } finally {
      setLoadingFeeds(false);
    }
  }, [subscriptions, setPodcastLatestEpisode]);

  useEffect(() => {
    fetchLatest();
  }, [fetchLatest]);

  const handlePlayEpisode = async (episode: Episode) => {
    if (currentEpisode?.id === episode.id) {
      setIsPlaying(!isPlaying);
    } else {
      await setCurrentEpisode(episode);
      setIsPlaying(true);
    }
  };

  const getEpisodeProgressInfo = (episode: Episode) => {
    const saved = savedProgress[episode.id] || 0;
    const totalSec = parseDurationToSeconds(episode.duration);
    const isDone = finishedAt[episode.id] !== undefined;
    if (isDone) return { pct: 100, remainingText: 'Ouvido', isDone: true };
    if (saved <= 0) return { pct: 0, remainingText: null, isDone: false };
    if (totalSec && totalSec > 0) {
      const pct = Math.min(100, Math.round((saved / totalSec) * 100));
      const remMins = Math.max(1, Math.ceil((totalSec - saved) / 60));
      return { pct, remainingText: `Restam ${remMins} min`, isDone: false };
    }
    return { pct: 15, remainingText: `Em andamento`, isDone: false };
  };

  return (
    <div className="p-4 pb-36 min-h-screen bg-bg-main">
      {/* Header */}
      <div className="pt-safe pb-6 flex items-end justify-between">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-text-main mb-1">Ouvindo Agora</h1>
          <p className="text-[10px] font-bold text-text-muted uppercase tracking-widest px-0.5">Seu feed de podcasts atualizados</p>
        </div>
        {subscriptions.length > 0 && (
          <button
            onClick={fetchLatest}
            disabled={loadingFeeds}
            title="Atualizar feeds"
            className="p-2.5 rounded-xl bg-bg-surface border border-white/5 text-text-muted hover:text-text-main hover:bg-bg-surface-hover transition-all disabled:opacity-50"
          >
            <RefreshCw size={16} className={clsx(loadingFeeds && "animate-spin text-accent-main")} />
          </button>
        )}
      </div>

      {/* Continue Listening Hero Card */}
      {pendingEpisode && (() => {
        const isPlayingPending = currentEpisode?.id === pendingEpisode.id && isPlaying;
        const progInfo = getEpisodeProgressInfo(pendingEpisode);

        return (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => handlePlayEpisode(pendingEpisode)}
            className="mb-8 p-4 rounded-2xl bg-bg-surface hover:bg-bg-surface-hover border border-white/5 cursor-pointer transition-all duration-300 relative overflow-hidden group shadow-lg flex flex-col gap-3 min-w-0"
          >
            <div className="flex gap-4 items-center min-w-0">
              {/* Cover image */}
              <div className="relative w-16 h-16 shrink-0 rounded-xl overflow-hidden bg-bg-main border border-white/5 shadow-md">
                <img 
                  src={pendingEpisode.episodeArtwork || pendingEpisode.podcastArtwork} 
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105" 
                  alt={pendingEpisode.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                {isPlayingPending && (
                  <div className="absolute inset-0 bg-accent-main/20 flex items-center justify-center backdrop-blur-[1px]">
                    <div className="flex gap-1 items-end h-5">
                      <div className="w-1 bg-accent-main animate-[music-bar_0.6s_ease-in-out_infinite]" />
                      <div className="w-1 bg-accent-main animate-[music-bar_0.8s_ease-in-out_infinite]" />
                      <div className="w-1 bg-accent-main animate-[music-bar_0.7s_ease-in-out_infinite]" />
                    </div>
                  </div>
                )}
              </div>
              
              <div className="flex-1 min-w-0 flex flex-col justify-center">
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="text-[9px] font-black uppercase tracking-wider text-accent-main">
                    {isPlayingPending ? 'Tocando Agora' : progInfo.pct > 0 ? 'Continuar Ouvindo' : 'Sugestão Recente'}
                  </span>
                  {progInfo.remainingText && (
                    <span className="text-[9px] font-bold text-text-muted">
                      • {progInfo.remainingText}
                    </span>
                  )}
                </div>
                <h3 className="font-bold text-sm leading-tight text-text-main line-clamp-1 group-hover:text-accent-main transition-colors duration-200">
                  {pendingEpisode.title}
                </h3>
                <p className="text-[11px] text-text-muted font-bold truncate mt-1">
                  {pendingEpisode.podcastName}
                </p>
              </div>
              
              <div className="flex items-center shrink-0">
                <div className={clsx(
                  "w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 shadow-md",
                  isPlayingPending
                    ? "bg-accent-main text-accent-text"
                    : "bg-white/10 group-hover:bg-accent-main group-hover:text-accent-text text-text-main"
                )}>
                  {isPlayingPending ? (
                    <Pause size={16} fill="currentColor" />
                  ) : (
                    <Play size={16} fill="currentColor" className="ml-0.5" />
                  )}
                </div>
              </div>
            </div>

            {progInfo.pct > 0 && !progInfo.isDone && (
              <div className="w-full h-1 bg-white/5 rounded-full overflow-hidden">
                <div
                  className="h-full bg-accent-main rounded-full transition-all duration-300"
                  style={{ width: `${progInfo.pct}%` }}
                />
              </div>
            )}
          </motion.div>
        );
      })()}

      {/* Segmented Switcher: Novidades (Inbox) | Inscrições */}
      {subscriptions.length > 0 && (
        <div className="mb-6 bg-bg-surface p-1 rounded-2xl border border-white/5 grid grid-cols-2 gap-1">
          <button
            onClick={() => setActiveView('inbox')}
            className={clsx(
              'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all',
              activeView === 'inbox'
                ? 'bg-accent-main text-accent-text shadow-md'
                : 'text-text-muted hover:text-text-main'
            )}
          >
            <InboxIcon size={14} />
            <span>Novidades</span>
            {unheardCount > 0 && (
              <span
                className={clsx(
                  'px-1.5 py-0.5 rounded-full text-[9px] font-black',
                  activeView === 'inbox'
                    ? 'bg-black/20 text-accent-text'
                    : 'bg-accent-main/15 text-accent-main'
                )}
              >
                {unheardCount > 99 ? '99+' : unheardCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveView('subscriptions')}
            className={clsx(
              'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all',
              activeView === 'subscriptions'
                ? 'bg-accent-main text-accent-text shadow-md'
                : 'text-text-muted hover:text-text-main'
            )}
          >
            <LayoutGrid size={14} />
            <span>Inscrições</span>
            <span
              className={clsx(
                'px-1.5 py-0.5 rounded-full text-[9px] font-black',
                activeView === 'subscriptions'
                  ? 'bg-black/20 text-accent-text'
                  : 'bg-white/10 text-text-muted'
              )}
            >
              {subscriptions.length}
            </span>
          </button>
        </div>
      )}

      {subscriptions.length > 0 && activeView === 'inbox' ? (
        <Inbox
          episodes={inboxEpisodes}
          subscriptions={subscriptions}
          loading={loadingFeeds}
          onSelectPodcast={onSelectPodcast}
          onExplore={onExplore}
        />
      ) : (
        <div className="mb-4">
          <div className="flex items-center justify-between mb-4 px-1">
            <h2 className="text-xs font-bold text-text-muted uppercase tracking-widest">Suas Inscrições</h2>
            {subscriptions.length > 0 && (
              <span className="text-[10px] font-bold text-text-muted bg-bg-surface px-2 py-0.5 rounded-full border border-white/5">
                {subscriptions.length}
              </span>
            )}
          </div>
          {subscriptions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center px-6 bg-bg-surface rounded-2xl border border-dashed border-white/10">
              <div className="w-16 h-16 bg-accent-main/10 text-accent-main rounded-full flex items-center justify-center mb-4">
                <Compass size={30} />
              </div>
              <h2 className="text-lg font-bold mb-1 text-text-main">Sua biblioteca está vazia</h2>
              <p className="text-text-muted text-xs max-w-xs mb-6 leading-relaxed">
                Explore os principais podcasts do Brasil ou pesquise seus programas favoritos para começar.
              </p>
              {onExplore && (
                <button
                  onClick={onExplore}
                  className="px-6 py-3 rounded-xl bg-accent-main text-accent-text text-xs font-black uppercase tracking-wider shadow-lg hover:scale-105 active:scale-95 transition-all"
                >
                  Explorar Podcasts
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {subscriptions.map((podcast, index) => {
                const lastViewed = podcastLastViewed[podcast.collectionId] || 0;
                const latestEpisode = podcastLatestEpisode[podcast.collectionId] || 0;
                const hasNewEpisode = latestEpisode > lastViewed;

                return (
                  <motion.button
                    key={podcast.collectionId}
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.03 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => onSelectPodcast(podcast)}
                    className="text-left group flex flex-col bg-bg-surface hover:bg-bg-surface-hover rounded-2xl p-3 border border-white/5 transition-all shadow-md"
                  >
                    <div className="relative aspect-square rounded-xl overflow-hidden bg-bg-surface mb-3 shadow-lg">
                      <img
                        src={podcast.artworkUrl600}
                        alt={podcast.collectionName}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        loading="lazy"
                        referrerPolicy="no-referrer"
                      />
                      
                      {hasNewEpisode && (
                        <div className="absolute top-2.5 right-2.5 px-2 py-0.5 bg-accent-main text-accent-text text-[9px] font-black uppercase tracking-wider rounded-full shadow-lg">
                          Novo
                        </div>
                      )}
                    </div>
                    <h3 className="font-bold text-sm line-clamp-1 leading-tight group-hover:text-accent-main transition-colors text-text-main px-1">
                      {podcast.collectionName}
                    </h3>
                    <p className="text-[10px] font-bold text-text-muted truncate mt-1 px-1 uppercase tracking-wider">{podcast.artistName}</p>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
