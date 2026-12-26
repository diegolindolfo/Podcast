import { useMemo } from 'react';
import { useStore } from '../store';
import { useShallow } from 'zustand/react/shallow';
import { Podcast } from '../types';
import {
  calculateStreaks,
  formatListeningTotal,
  getLast7DaysActivity,
  getTopPodcasts,
} from '../services/stats';
import { Clock, CheckCircle2, Zap, Flame, BarChart3, Award } from 'lucide-react';
import { motion } from 'motion/react';
import { clsx } from 'clsx';

interface StatsProps {
  onSelectPodcast?: (podcast: Podcast) => void;
}

export function Stats({ onSelectPodcast }: StatsProps) {
  const { listeningStats, finishedAt, subscriptions } = useStore(
    useShallow((s) => ({
      listeningStats: s.listeningStats,
      finishedAt: s.finishedAt,
      subscriptions: s.subscriptions,
    }))
  );

  const effectiveCompleted = useMemo(
    () => Math.max(listeningStats.episodesCompleted, Object.keys(finishedAt).length),
    [listeningStats.episodesCompleted, finishedAt]
  );

  const streaks = useMemo(
    () => calculateStreaks(listeningStats.dailySeconds),
    [listeningStats.dailySeconds]
  );

  const last7Days = useMemo(
    () => getLast7DaysActivity(listeningStats.dailySeconds),
    [listeningStats.dailySeconds]
  );

  const weeklyTotalMinutes = useMemo(
    () => last7Days.reduce((acc, day) => acc + day.minutes, 0),
    [last7Days]
  );

  const maxDayMinutes = useMemo(
    () => Math.max(1, ...last7Days.map((d) => d.minutes)),
    [last7Days]
  );

  const topPodcasts = useMemo(
    () => getTopPodcasts(listeningStats.byPodcast, 5),
    [listeningStats.byPodcast]
  );

  const maxPodSeconds = topPodcasts.length > 0 ? Math.max(1, topPodcasts[0].realSeconds) : 1;

  const kpis = [
    {
      label: 'Tempo Ouvido',
      value: formatListeningTotal(listeningStats.totalRealSeconds),
      subtitle: 'reprodução real',
      icon: Clock,
      accent: false,
    },
    {
      label: 'Concluídos',
      value: String(effectiveCompleted),
      subtitle: effectiveCompleted === 1 ? 'episódio' : 'episódios',
      icon: CheckCircle2,
      accent: false,
    },
    {
      label: 'Tempo Economizado',
      value: formatListeningTotal(listeningStats.totalTimeSavedSeconds),
      subtitle: 'em velocidades > 1x',
      icon: Zap,
      accent: true,
    },
    {
      label: 'Sequência Atual',
      value: `${streaks.currentStreak} ${streaks.currentStreak === 1 ? 'dia' : 'dias'}`,
      subtitle: `Recorde: ${streaks.longestStreak}d`,
      icon: Flame,
      accent: streaks.currentStreak > 0,
    },
  ];

  return (
    <div className="space-y-5">
      {/* KPI Bento Grid */}
      <div className="grid grid-cols-2 gap-3">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <motion.div
              key={kpi.label}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.04 }}
              className="bg-bg-surface border border-white/5 rounded-2xl p-4 shadow-lg flex flex-col gap-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-text-muted">
                  {kpi.label}
                </span>
                <div
                  className={clsx(
                    'w-7 h-7 rounded-lg flex items-center justify-center',
                    kpi.accent
                      ? 'bg-accent-main/15 text-accent-main'
                      : 'bg-white/5 text-text-muted'
                  )}
                >
                  <Icon size={15} />
                </div>
              </div>
              <div className="text-2xl font-black tracking-tight text-text-main leading-none">
                {kpi.value}
              </div>
              <span className="text-[10px] font-bold text-text-muted">
                {kpi.subtitle}
              </span>
            </motion.div>
          );
        })}
      </div>

      {/* Last 7 Days Activity Chart */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.16 }}
        className="bg-bg-surface border border-white/5 rounded-2xl p-5 shadow-lg"
      >
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <BarChart3 size={16} className="text-accent-main" />
            <h2 className="text-xs font-black uppercase tracking-widest text-text-main">
              Últimos 7 Dias
            </h2>
          </div>
          <span className="text-[10px] font-bold text-text-muted bg-white/5 px-2.5 py-1 rounded-full">
            {weeklyTotalMinutes} min • média {Math.round(weeklyTotalMinutes / 7)} min/dia
          </span>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-36 pt-6">
          {last7Days.map((day, idx) => {
            const pct = day.minutes > 0 ? Math.max(10, (day.minutes / maxDayMinutes) * 100) : 4;
            return (
              <div key={day.dateKey} className="flex flex-col items-center h-full justify-end gap-2">
                <span className="text-[9px] font-bold text-text-muted h-3 leading-none">
                  {day.minutes > 0 ? `${day.minutes}m` : ''}
                </span>
                <div className="w-full max-w-[32px] h-24 bg-white/5 rounded-xl flex items-end overflow-hidden">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${pct}%` }}
                    transition={{ delay: 0.18 + idx * 0.03, duration: 0.4 }}
                    className={clsx(
                      'w-full rounded-xl',
                      day.minutes === 0
                        ? 'bg-white/10'
                        : day.isToday
                        ? 'bg-accent-main'
                        : 'bg-accent-main/55'
                    )}
                  />
                </div>
                <span
                  className={clsx(
                    'text-[10px] font-bold uppercase',
                    day.isToday ? 'text-accent-main' : 'text-text-muted'
                  )}
                >
                  {day.label}
                </span>
              </div>
            );
          })}
        </div>
      </motion.section>

      {/* Top Podcasts Ranking */}
      <motion.section
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.22 }}
        className="bg-bg-surface border border-white/5 rounded-2xl p-5 shadow-lg"
      >
        <div className="flex items-center gap-2 mb-4">
          <Award size={16} className="text-accent-main" />
          <h2 className="text-xs font-black uppercase tracking-widest text-text-main">
            Top Podcasts
          </h2>
        </div>

        {topPodcasts.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm font-bold text-text-main mb-1">
              Ainda sem dados suficientes
            </p>
            <p className="text-xs text-text-muted max-w-xs mx-auto leading-relaxed">
              Suas estatísticas de escuta, tempo economizado e ranking de programas começam a ser contabilizados automaticamente enquanto você ouve episódios.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {topPodcasts.map((pod, idx) => {
              const matched = subscriptions.find((s) => s.collectionId === pod.podcastId);
              const pct = pod.realSeconds > 0
                ? Math.max(8, Math.round((pod.realSeconds / maxPodSeconds) * 100))
                : 8;
              return (
                <div
                  key={pod.podcastId}
                  onClick={() => matched && onSelectPodcast?.(matched)}
                  className={clsx(
                    'flex items-center gap-3 group',
                    matched && onSelectPodcast ? 'cursor-pointer' : ''
                  )}
                >
                  <span className="w-5 text-center text-xs font-black text-text-muted">
                    #{idx + 1}
                  </span>
                  <img
                    src={pod.podcastArtwork}
                    alt={pod.podcastName}
                    className="w-11 h-11 rounded-xl object-cover bg-bg-main shrink-0 border border-white/5"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <h3
                        className={clsx(
                          'text-xs font-bold text-text-main truncate',
                          matched && onSelectPodcast && 'group-hover:text-accent-main transition-colors'
                        )}
                      >
                        {pod.podcastName}
                      </h3>
                      <span className="text-[11px] font-black text-accent-main shrink-0">
                        {formatListeningTotal(pod.realSeconds)}
                      </span>
                    </div>
                    <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden mb-1">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ delay: 0.25 + idx * 0.04, duration: 0.4 }}
                        className="h-full bg-accent-main rounded-full"
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-text-muted">
                      {pod.episodesFinished}{' '}
                      {pod.episodesFinished === 1 ? 'episódio concluído' : 'episódios concluídos'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </motion.section>

      {listeningStats.totalRealSeconds === 0 && (
        <p className="text-[11px] text-center text-text-muted px-4">
          Dica: o tempo ouvido é salvo localmente no seu dispositivo a cada poucos segundos de reprodução real (saltos na barra não inflam os números).
        </p>
      )}
    </div>
  );
}
