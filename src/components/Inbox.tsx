import { useState, useMemo, useRef, useEffect } from 'react';
import { Episode, Podcast } from '../types';
import { useStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { downloadEpisode, deleteDownloadedEpisode } from '../services/downloader';
import {
  InboxStatusFilter,
  InboxTimeframeFilter,
  filterInboxEpisodes,
} from '../services/inbox';
import { formatDuration, parseDurationToSeconds } from '../utils';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import {
  Play,
  Pause,
  Plus,
  Check,
  CheckCircle2,
  CheckCheck,
  ListPlus,
  Download,
  Compass,
  Sparkles,
  X,
  RotateCcw,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { clsx } from 'clsx';

interface InboxProps {
  episodes: Episode[];
  subscriptions: Podcast[];
  loading: boolean;
  onSelectPodcast: (podcast: Podcast) => void;
  onExplore?: () => void;
}

const PAGE_SIZE = 20;

export function Inbox({
  episodes,
  subscriptions,
  loading,
  onSelectPodcast,
  onExplore,
}: InboxProps) {
  const {
    currentEpisode,
    isPlaying,
    setCurrentEpisode,
    setIsPlaying,
    queue,
    addToQueue,
    addMultipleToQueue,
    downloads,
    savedProgress,
    finishedAt,
    toggleEpisodeFinished,
    markMultipleEpisodesFinished,
  } = useStore(
    useShallow((s) => ({
      currentEpisode: s.currentEpisode,
      isPlaying: s.isPlaying,
      setCurrentEpisode: s.setCurrentEpisode,
      setIsPlaying: s.setIsPlaying,
      queue: s.queue,
      addToQueue: s.addToQueue,
      addMultipleToQueue: s.addMultipleToQueue,
      downloads: s.downloads,
      savedProgress: s.savedProgress,
      finishedAt: s.finishedAt,
      toggleEpisodeFinished: s.toggleEpisodeFinished,
      markMultipleEpisodesFinished: s.markMultipleEpisodesFinished,
    }))
  );

  const [status, setStatus] = useState<InboxStatusFilter>('unheard');
  const [timeframe, setTimeframe] = useState<InboxTimeframeFilter>('30d');
  const [selectedPodcastId, setSelectedPodcastId] = useState<number | 'all'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [confirmMarkAll, setConfirmMarkAll] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [toast, setToast] = useState<{ text: string; undoEpisodeId?: string } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (text: string, undoEpisodeId?: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ text, undoEpisodeId });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 3500);
  };

  const unheardTotal = useMemo(
    () => episodes.filter((ep) => finishedAt[ep.id] === undefined).length,
    [episodes, finishedAt]
  );

  const inProgressTotal = useMemo(
    () =>
      episodes.filter(
        (ep) => finishedAt[ep.id] === undefined && (savedProgress[ep.id] || 0) > 0
      ).length,
    [episodes, finishedAt, savedProgress]
  );

  const filteredEpisodes = useMemo(
    () =>
      filterInboxEpisodes(episodes, {
        status,
        timeframe,
        podcastId: selectedPodcastId,
        savedProgress,
        finishedAt,
      }),
    [episodes, status, timeframe, selectedPodcastId, savedProgress, finishedAt]
  );

  const visibleUnheardIds = useMemo(
    () =>
      filteredEpisodes
        .filter((ep) => finishedAt[ep.id] === undefined)
        .map((ep) => ep.id),
    [filteredEpisodes, finishedAt]
  );

  const podcastsPresent = useMemo(() => {
    const ids = new Set(episodes.map((e) => e.podcastId));
    return subscriptions.filter((sub) => ids.has(sub.collectionId));
  }, [episodes, subscriptions]);

  const handlePlay = async (episode: Episode) => {
    if (currentEpisode?.id === episode.id) {
      setIsPlaying(!isPlaying);
    } else {
      await setCurrentEpisode(episode);
      setIsPlaying(true);
    }
  };

  const handleToggleHeard = async (episode: Episode) => {
    const wasFinished = finishedAt[episode.id] !== undefined;
    await toggleEpisodeFinished(episode.id);
    if (!wasFinished && status === 'unheard') {
      showToast('Marcado como ouvido', episode.id);
    }
  };

  const handleUndoMarkHeard = async () => {
    if (!toast?.undoEpisodeId) return;
    const id = toast.undoEpisodeId;
    setToast(null);
    await toggleEpisodeFinished(id);
  };

  const handleEnqueueAll = async () => {
    const batch = filteredEpisodes
      .filter((ep) => finishedAt[ep.id] === undefined)
      .slice(0, 15);
    if (batch.length === 0) return;
    const added = await addMultipleToQueue(batch);
    if (added > 0) {
      showToast(
        added === 1
          ? '1 episódio adicionado à fila'
          : `${added} episódios adicionados à fila`
      );
    } else {
      showToast('Todos já estão na fila');
    }
  };

  const handleMarkAllHeard = async () => {
    if (visibleUnheardIds.length === 0) {
      setConfirmMarkAll(false);
      return;
    }
    const count = visibleUnheardIds.length;
    await markMultipleEpisodesFinished(visibleUnheardIds);
    setConfirmMarkAll(false);
    showToast(
      count === 1
        ? '1 episódio marcado como ouvido'
        : `${count} episódios marcados como ouvidos`
    );
  };

  const handleDownload = async (episode: Episode, isDownloaded: boolean) => {
    if (isDownloaded) {
      await deleteDownloadedEpisode(episode.id, episode.audioUrl);
      showToast('Download removido');
    } else {
      setDownloadProgress((prev) => ({ ...prev, [episode.id]: 0 }));
      try {
        await downloadEpisode(episode, (pct) => {
          setDownloadProgress((prev) => ({ ...prev, [episode.id]: pct }));
        });
        showToast('Episódio baixado para ouvir offline');
      } catch {
        showToast('Falha ao baixar episódio');
      } finally {
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[episode.id];
          return next;
        });
      }
    }
  };

  if (subscriptions.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-14 text-center px-6 bg-bg-surface rounded-2xl border border-dashed border-white/10">
        <div className="w-16 h-16 bg-accent-main/10 text-accent-main rounded-full flex items-center justify-center mb-4">
          <Compass size={30} />
        </div>
        <h2 className="text-lg font-bold mb-1 text-text-main">Sua biblioteca está vazia</h2>
        <p className="text-text-muted text-xs max-w-xs mb-6 leading-relaxed">
          Explore os principais podcasts do Brasil ou pesquise seus programas favoritos para montar seu feed.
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
    );
  }

  return (
    <div className="space-y-4">
      {/* Toast Notification */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-36 left-4 right-4 max-w-md mx-auto z-50 bg-bg-surface/95 backdrop-blur-xl border border-accent-main/30 rounded-2xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3"
          >
            <span className="text-xs font-bold text-text-main">{toast.text}</span>
            {toast.undoEpisodeId && (
              <button
                onClick={handleUndoMarkHeard}
                className="inline-flex items-center gap-1 text-xs font-black text-accent-main uppercase tracking-wider hover:underline shrink-0"
              >
                <RotateCcw size={12} />
                Desfazer
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Filter Bar */}
      <div className="space-y-3">
        {/* Status Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'unheard' as const, label: `Não ouvidos (${unheardTotal})` },
              { id: 'in_progress' as const, label: `Em andamento (${inProgressTotal})` },
              { id: 'all' as const, label: 'Todos' },
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => {
                  setStatus(item.id);
                  setVisibleCount(PAGE_SIZE);
                  setConfirmMarkAll(false);
                }}
                className={clsx(
                  'px-3 py-1.5 rounded-full text-[11px] font-bold transition-all border',
                  status === item.id
                    ? 'bg-accent-main text-accent-text border-accent-main shadow-md'
                    : 'bg-bg-surface text-text-muted border-white/5 hover:text-text-main hover:bg-bg-surface-hover'
                )}
              >
                {item.label}
              </button>
            ))}
          </div>

          {/* Timeframe Pills */}
          <div className="flex items-center gap-1 bg-bg-surface rounded-full p-1 border border-white/5">
            {[
              { id: '7d' as const, label: '7d' },
              { id: '30d' as const, label: '30d' },
              { id: 'all' as const, label: 'Tudo' },
            ].map((tf) => (
              <button
                key={tf.id}
                onClick={() => {
                  setTimeframe(tf.id);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={clsx(
                  'px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider transition-all',
                  timeframe === tf.id
                    ? 'bg-white/15 text-text-main'
                    : 'text-text-muted hover:text-text-main'
                )}
              >
                {tf.label}
              </button>
            ))}
          </div>
        </div>

        {/* Podcast Filter Chips */}
        {subscriptions.length >= 2 && podcastsPresent.length >= 2 && (
          <div className="flex overflow-x-auto gap-2 pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
            <button
              onClick={() => {
                setSelectedPodcastId('all');
                setVisibleCount(PAGE_SIZE);
              }}
              className={clsx(
                'shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold border transition-all',
                selectedPodcastId === 'all'
                  ? 'bg-white/10 text-text-main border-white/20'
                  : 'bg-bg-surface text-text-muted border-white/5 hover:text-text-main'
              )}
            >
              Todos os podcasts
            </button>
            {podcastsPresent.map((pod) => (
              <button
                key={pod.collectionId}
                onClick={() => {
                  setSelectedPodcastId(pod.collectionId);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={clsx(
                  'shrink-0 flex items-center gap-2 pr-3 pl-1.5 py-1 rounded-xl text-[11px] font-bold border transition-all max-w-[190px]',
                  selectedPodcastId === pod.collectionId
                    ? 'bg-accent-main/15 text-accent-main border-accent-main/30'
                    : 'bg-bg-surface text-text-muted border-white/5 hover:text-text-main'
                )}
              >
                <img
                  src={pod.artworkUrl600}
                  alt=""
                  className="w-5 h-5 rounded-md object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
                <span className="truncate">{pod.collectionName}</span>
              </button>
            ))}
          </div>
        )}

        {/* Batch Actions */}
        {visibleUnheardIds.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[10px] font-bold uppercase tracking-widest text-text-muted px-1">
              {filteredEpisodes.length}{' '}
              {filteredEpisodes.length === 1 ? 'episódio' : 'episódios'}
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={handleEnqueueAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-surface hover:bg-bg-surface-hover border border-white/5 text-[11px] font-bold text-text-main transition-all"
              >
                <ListPlus size={14} className="text-accent-main" />
                Enfileirar tudo
              </button>

              {confirmMarkAll ? (
                <div className="flex items-center gap-1 bg-bg-surface border border-white/10 rounded-xl p-1">
                  <button
                    onClick={handleMarkAllHeard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-accent-main text-accent-text text-[10px] font-black uppercase tracking-wider"
                  >
                    <Check size={12} />
                    Confirmar
                  </button>
                  <button
                    onClick={() => setConfirmMarkAll(false)}
                    className="p-1 text-text-muted hover:text-text-main"
                    aria-label="Cancelar"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmMarkAll(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-bg-surface hover:bg-bg-surface-hover border border-white/5 text-[11px] font-bold text-text-muted hover:text-text-main transition-all"
                >
                  <CheckCheck size={14} />
                  Marcar todos
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Loading Skeletons */}
      {loading && episodes.length === 0 ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="p-4 rounded-2xl bg-bg-surface border border-white/5 flex gap-4 animate-pulse"
            >
              <div className="w-16 h-16 rounded-xl bg-white/5 shrink-0" />
              <div className="flex-1 space-y-2 py-1">
                <div className="h-3 bg-white/5 rounded w-1/3" />
                <div className="h-4 bg-white/10 rounded w-11/12" />
                <div className="h-3 bg-white/5 rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredEpisodes.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-14 px-6 text-center bg-bg-surface rounded-2xl border border-white/5">
          <div className="w-14 h-14 rounded-full bg-accent-main/10 text-accent-main flex items-center justify-center mb-3">
            <Sparkles size={26} />
          </div>
          <h3 className="text-lg font-bold text-text-main mb-1">
            {status === 'unheard'
              ? 'Tudo em dia!'
              : status === 'in_progress'
              ? 'Nenhum episódio em andamento'
              : 'Nenhum episódio encontrado'}
          </h3>
          <p className="text-xs text-text-muted max-w-xs mb-5 leading-relaxed">
            {status === 'unheard'
              ? 'Você ouviu todas as novidades neste filtro. Volte mais tarde ou veja episódios anteriores.'
              : 'Tente mudar o período ou selecionar outro podcast.'}
          </p>
          {(status !== 'all' || timeframe !== 'all' || selectedPodcastId !== 'all') && (
            <button
              onClick={() => {
                setStatus('all');
                setTimeframe('all');
                setSelectedPodcastId('all');
              }}
              className="px-5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-text-main text-xs font-bold transition-all"
            >
              Ver todos
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredEpisodes.slice(0, visibleCount).map((episode, index) => {
            const isPlayingThis = currentEpisode?.id === episode.id && isPlaying;
            const isFinished = finishedAt[episode.id] !== undefined;
            const isQueued = queue.some((q) => q.id === episode.id);
            const isDownloaded = downloads.some((d) => d.id === episode.id);
            const savedSec = savedProgress[episode.id] || 0;
            const totalSec = parseDurationToSeconds(episode.duration);
            const progressPct =
              !isFinished && savedSec > 0 && totalSec
                ? Math.min(100, Math.round((savedSec / totalSec) * 100))
                : 0;
            const remainingMins =
              !isFinished && savedSec > 0 && totalSec && totalSec > savedSec
                ? Math.max(1, Math.ceil((totalSec - savedSec) / 60))
                : null;
            const matchedPodcast = subscriptions.find(
              (s) => s.collectionId === episode.podcastId
            );

            return (
              <motion.div
                key={episode.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(index * 0.02, 0.2) }}
                className="group relative overflow-hidden p-4 rounded-2xl bg-bg-surface hover:bg-bg-surface-hover border border-white/5 shadow-lg transition-all"
              >
                <div className="flex gap-3.5 items-start">
                  <div
                    onClick={() => handlePlay(episode)}
                    className="relative w-16 h-16 rounded-xl overflow-hidden shrink-0 bg-bg-main cursor-pointer shadow-md border border-white/5"
                  >
                    <img
                      src={episode.episodeArtwork || episode.podcastArtwork}
                      alt={episode.title}
                      className="w-full h-full object-cover"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    {isPlayingThis && (
                      <div className="absolute inset-0 bg-accent-main/25 flex items-center justify-center backdrop-blur-[1px]">
                        <div className="flex gap-1 items-end h-5">
                          <div className="w-1 bg-accent-text animate-[music-bar_0.6s_ease-in-out_infinite]" />
                          <div className="w-1 bg-accent-text animate-[music-bar_0.8s_ease-in-out_infinite]" />
                          <div className="w-1 bg-accent-text animate-[music-bar_0.7s_ease-in-out_infinite]" />
                        </div>
                      </div>
                    )}
                    {progressPct > 0 && (
                      <div className="absolute bottom-0 left-0 right-0 h-1 bg-black/50">
                        <div
                          className="h-full bg-accent-main"
                          style={{ width: `${progressPct}%` }}
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-text-muted mb-1">
                      <button
                        onClick={() => matchedPodcast && onSelectPodcast(matchedPodcast)}
                        className="text-accent-main hover:underline truncate max-w-[160px]"
                      >
                        {episode.podcastName}
                      </button>
                      {episode.pubDate && (
                        <>
                          <span>•</span>
                          <span>
                            {(() => {
                              const date = new Date(episode.pubDate);
                              return isNaN(date.getTime())
                                ? ''
                                : format(date, "d 'de' MMM", { locale: ptBR });
                            })()}
                          </span>
                        </>
                      )}
                      {isFinished ? (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1 text-accent-main">
                            <CheckCircle2 size={11} /> Ouvido
                          </span>
                        </>
                      ) : remainingMins ? (
                        <>
                          <span>•</span>
                          <span className="text-accent-main">Restam {remainingMins} min</span>
                        </>
                      ) : episode.duration ? (
                        <>
                          <span>•</span>
                          <span>{formatDuration(episode.duration)}</span>
                        </>
                      ) : null}
                    </div>

                    <h3
                      onClick={() => handlePlay(episode)}
                      className={clsx(
                        'font-bold text-sm leading-snug line-clamp-2 cursor-pointer transition-colors mb-3',
                        currentEpisode?.id === episode.id
                          ? 'text-accent-main'
                          : 'text-text-main group-hover:text-accent-main'
                      )}
                    >
                      {episode.title}
                    </h3>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handlePlay(episode)}
                        className={clsx(
                          'flex items-center gap-1.5 px-4 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all hover:scale-105 active:scale-95',
                          isPlayingThis
                            ? 'bg-accent-main text-accent-text'
                            : 'bg-white/5 text-text-main hover:bg-white/10'
                        )}
                      >
                        {isPlayingThis ? (
                          <Pause size={13} fill="currentColor" />
                        ) : (
                          <Play size={13} fill="currentColor" className="ml-0.5" />
                        )}
                        {isPlayingThis
                          ? 'Pausar'
                          : savedSec > 0 && !isFinished
                          ? 'Continuar'
                          : 'Ouvir'}
                      </button>

                      <button
                        onClick={() => addToQueue(episode)}
                        disabled={isQueued}
                        title={isQueued ? 'Já está na fila' : 'Adicionar à fila'}
                        className={clsx(
                          'w-9 h-9 rounded-xl flex items-center justify-center transition-all',
                          isQueued
                            ? 'bg-accent-main/10 text-accent-main cursor-not-allowed'
                            : 'bg-white/5 text-text-muted hover:bg-white/10 hover:text-text-main'
                        )}
                      >
                        {isQueued ? <Check size={15} /> : <Plus size={15} />}
                      </button>

                      <button
                        onClick={() => handleToggleHeard(episode)}
                        title={
                          isFinished
                            ? 'Marcar como não ouvido'
                            : 'Marcar como ouvido'
                        }
                        className={clsx(
                          'w-9 h-9 rounded-xl flex items-center justify-center transition-all',
                          isFinished
                            ? 'bg-accent-main/15 text-accent-main'
                            : 'bg-white/5 text-text-muted hover:bg-white/10 hover:text-text-main'
                        )}
                      >
                        <CheckCircle2 size={15} />
                      </button>

                      <div className="ml-auto">
                        {downloadProgress[episode.id] !== undefined ? (
                          <span className="text-[10px] font-black text-accent-main bg-accent-main/10 px-2.5 py-1.5 rounded-xl animate-pulse">
                            {downloadProgress[episode.id]}%
                          </span>
                        ) : (
                          <button
                            onClick={() => handleDownload(episode, isDownloaded)}
                            title={
                              isDownloaded ? 'Remover download' : 'Baixar episódio'
                            }
                            className={clsx(
                              'w-9 h-9 rounded-xl flex items-center justify-center transition-all',
                              isDownloaded
                                ? 'bg-accent-main/10 text-accent-main'
                                : 'bg-white/5 text-text-muted hover:bg-white/10 hover:text-text-main'
                            )}
                          >
                            {isDownloaded ? <Check size={15} /> : <Download size={15} />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}

          {visibleCount < filteredEpisodes.length && (
            <div className="flex justify-center pt-3 pb-4">
              <button
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="px-6 py-2.5 rounded-xl bg-bg-surface border border-white/10 text-text-main hover:border-accent-main/40 text-xs font-bold transition-all"
              >
                Carregar mais ({filteredEpisodes.length - visibleCount} restantes)
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
