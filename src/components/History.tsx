import { useState } from 'react';
import { useStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Play, Pause, Trash2, X, Check, CheckCircle2, BarChart3 } from 'lucide-react';
import { HistoryIcon } from './CustomIcons';
import { Stats } from './Stats';
import { Podcast } from '../types';
import { clsx } from 'clsx';
import { parseDurationToSeconds } from '../utils';
import { motion, AnimatePresence } from 'motion/react';

interface HistoryProps {
  onSelectPodcast?: (podcast: Podcast) => void;
}

export function History({ onSelectPodcast }: HistoryProps) {
  const { history, currentEpisode, isPlaying, setIsPlaying, setCurrentEpisode, clearHistory, savedProgress, finishedAt } = useStore(useShallow((s) => ({
    history: s.history,
    currentEpisode: s.currentEpisode,
    isPlaying: s.isPlaying,
    setIsPlaying: s.setIsPlaying,
    setCurrentEpisode: s.setCurrentEpisode,
    clearHistory: s.clearHistory,
    savedProgress: s.savedProgress,
    finishedAt: s.finishedAt,
  })));
  const [showConfirm, setShowConfirm] = useState(false);
  const [activeTab, setActiveTab] = useState<'history' | 'stats'>('history');

  const handlePlay = async (episode: any) => {
    if (currentEpisode?.id === episode.id) {
      setIsPlaying(!isPlaying);
    } else {
      await setCurrentEpisode(episode);
      setIsPlaying(true);
    }
  };

  return (
    <div className="p-4 pb-36 min-h-screen bg-bg-main">
      <div className="pt-safe pb-4 flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-text-main">
            {activeTab === 'history' ? 'Histórico' : 'Estatísticas'}
          </h1>
          <p className="text-text-muted text-sm mt-1">
            {activeTab === 'history' ? 'Episódios ouvidos recentemente' : 'Seu resumo de escuta local'}
          </p>
        </div>
        {activeTab === 'history' && history.length > 0 && (
          <div className="flex items-center gap-2">
            {showConfirm ? (
              <motion.div 
                initial={{ opacity: 0, scale: 0.9, x: 10 }}
                animate={{ opacity: 1, scale: 1, x: 0 }}
                className="flex items-center gap-1 bg-bg-surface rounded-xl p-1 border border-border-subtle shadow-xl"
              >
                <button 
                  onClick={() => {
                    clearHistory();
                    setShowConfirm(false);
                  }}
                  className="p-2 text-red-500 hover:bg-red-500/10 rounded-lg transition-colors"
                  title="Confirmar"
                >
                  <Check size={18} />
                </button>
                <button 
                  onClick={() => setShowConfirm(false)}
                  className="p-2 text-text-muted hover:bg-bg-surface-hover rounded-lg transition-colors"
                  title="Cancelar"
                >
                  <X size={18} />
                </button>
              </motion.div>
            ) : (
              <button 
                onClick={() => setShowConfirm(true)}
                className="flex items-center gap-2 px-4 py-2 rounded-xl bg-bg-surface text-text-muted hover:text-red-500 hover:bg-red-500/10 transition-all text-xs font-bold border border-border-subtle shadow-sm"
              >
                <Trash2 size={14} />
                Limpar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Segmented Switcher */}
      <div className="mb-6 bg-bg-surface p-1 rounded-2xl border border-white/5 grid grid-cols-2 gap-1">
        <button
          onClick={() => setActiveTab('history')}
          className={clsx(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all',
            activeTab === 'history'
              ? 'bg-accent-main text-accent-text shadow-md'
              : 'text-text-muted hover:text-text-main'
          )}
        >
          <HistoryIcon size={16} />
          <span>Histórico</span>
        </button>
        <button
          onClick={() => setActiveTab('stats')}
          className={clsx(
            'flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all',
            activeTab === 'stats'
              ? 'bg-accent-main text-accent-text shadow-md'
              : 'text-text-muted hover:text-text-main'
          )}
        >
          <BarChart3 size={16} />
          <span>Estatísticas</span>
        </button>
      </div>

      {activeTab === 'stats' ? (
        <Stats onSelectPodcast={onSelectPodcast} />
      ) : history.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-[55vh] text-center px-4">
          <div className="w-24 h-24 bg-bg-surface rounded-full flex items-center justify-center mb-6 border border-border-subtle shadow-2xl">
            <HistoryIcon size={60} className="text-text-muted opacity-50" />
          </div>
          <h2 className="text-2xl font-bold mb-3 text-text-main">Histórico Vazio</h2>
          <p className="text-text-muted text-base max-w-sm leading-relaxed">
            Os episódios que você ouvir aparecerão aqui para fácil acesso.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <AnimatePresence initial={false}>
            {history.map((episode, index) => {
              const isPlayingThis = currentEpisode?.id === episode.id && isPlaying;
              const isFinished = finishedAt[episode.id] !== undefined;
              const savedSec = savedProgress[episode.id] || 0;
              const totalSec = parseDurationToSeconds(episode.duration);
              const progressPct = !isFinished && savedSec > 0 && totalSec
                ? Math.min(100, Math.round((savedSec / totalSec) * 100))
                : 0;
              const remainingMins = !isFinished && savedSec > 0 && totalSec && totalSec > savedSec
                ? Math.max(1, Math.ceil((totalSec - savedSec) / 60))
                : null;
              
              return (
                <motion.div 
                  key={episode.id}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.03 }}
                  className="group flex gap-4 p-4 rounded-2xl bg-bg-surface hover:bg-bg-surface-hover transition-all border border-white/5 shadow-lg relative overflow-hidden"
                >
                  <div className="relative flex-shrink-0 w-20 h-20">
                    <img 
                      src={episode.episodeArtwork || episode.podcastArtwork} 
                      alt={episode.podcastName} 
                      className="w-full h-full rounded-xl object-cover shadow-xl"
                      loading="lazy"
                      referrerPolicy="no-referrer"
                    />
                    {isPlayingThis && (
                      <div className="absolute inset-0 bg-accent-main/20 flex items-center justify-center rounded-xl backdrop-blur-[2px]">
                        <div className="flex gap-1 items-end h-5">
                          <div className="w-1 bg-accent-main animate-[music-bar_0.6s_ease-in-out_infinite]" />
                          <div className="w-1 bg-accent-main animate-[music-bar_0.8s_ease-in-out_infinite]" />
                          <div className="w-1 bg-accent-main animate-[music-bar_0.7s_ease-in-out_infinite]" />
                        </div>
                      </div>
                    )}
                  </div>
                  
                  <div className="flex-1 min-w-0 flex flex-col justify-center">
                    <h3 className={clsx(
                      "font-bold text-sm leading-tight mb-1 truncate transition-colors",
                      currentEpisode?.id === episode.id ? "text-accent-main" : "text-text-main group-hover:text-accent-main"
                    )}>
                      {episode.title}
                    </h3>
                    <p className="text-xs text-text-muted font-bold truncate mb-1">{episode.podcastName}</p>
                    {(isFinished || remainingMins) && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-accent-main">
                        {isFinished ? (
                          <span className="inline-flex items-center gap-1">
                            <CheckCircle2 size={11} /> Ouvido
                          </span>
                        ) : (
                          <span>Restam {remainingMins} min</span>
                        )}
                      </div>
                    )}
                  </div>
                  
                  <div className="flex items-center">
                    <button 
                      onClick={() => handlePlay(episode)}
                      className="w-11 h-11 rounded-xl bg-white/5 flex items-center justify-center text-text-muted hover:bg-accent-main hover:text-accent-text transition-all hover:scale-105 active:scale-95 shadow-lg border border-white/5"
                    >
                      {isPlayingThis ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
                    </button>
                  </div>

                  {progressPct > 0 && (
                    <div className="absolute bottom-0 left-0 right-0 h-1 bg-white/5">
                      <div
                        className="h-full bg-accent-main"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}
