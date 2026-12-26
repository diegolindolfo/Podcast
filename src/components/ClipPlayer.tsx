import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Play, Pause, RotateCcw, Headphones, AlertCircle, Scissors, FastForward, ArrowRight } from 'lucide-react';
import { SharedClip } from '../types';
import { decodeClipPayload, formatClipDurationLabel } from '../services/clips';
import { formatClipTime } from '../utils';
import { clsx } from 'clsx';

interface ClipPlayerProps {
  encodedParam: string | null;
  onOpenFullEpisode: (clip: SharedClip, resumeAt: number) => Promise<void>;
  onGoHome: () => void;
}

const SPEED_OPTIONS = [1, 1.2, 1.5, 2];

export function ClipPlayer({ encodedParam, onOpenFullEpisode, onGoHome }: ClipPlayerProps) {
  const [clip, setClip] = useState<SharedClip | null>(null);
  const [loading, setLoading] = useState(true);
  const [audioSrc, setAudioSrc] = useState<string>('');
  const [usedProxy, setUsedProxy] = useState(false);
  const [audioError, setAudioError] = useState(false);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isFinishedClip, setIsFinishedClip] = useState(false);
  const [relTime, setRelTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);

  const audioRef = useRef<HTMLAudioElement>(null);
  const hasSeekedInitialRef = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setClip(null);
    setAudioError(false);
    setUsedProxy(false);
    setIsPlaying(false);
    setIsFinishedClip(false);
    setRelTime(0);
    hasSeekedInitialRef.current = false;

    if (!encodedParam) {
      setLoading(false);
      return;
    }

    decodeClipPayload(encodedParam)
      .then((decoded) => {
        if (!active) return;
        setClip(decoded);
        if (decoded) {
          setAudioSrc(decoded.a);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setClip(null);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [encodedParam]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, audioSrc]);

  // Sharp stop at clip end even between native timeupdate ticks
  useEffect(() => {
    if (!clip || !isPlaying) return;
    const interval = setInterval(() => {
      const el = audioRef.current;
      if (!el) return;
      const cur = el.currentTime;
      const duration = clip.e - clip.s;
      if (cur >= clip.e) {
        el.pause();
        el.currentTime = clip.e;
        setRelTime(duration);
        setIsPlaying(false);
        setIsFinishedClip(true);
      } else {
        setRelTime(Math.max(0, cur - clip.s));
      }
    }, 100);
    return () => clearInterval(interval);
  }, [clip, isPlaying]);

  const handleLoadedMetadata = () => {
    const el = audioRef.current;
    if (!el || !clip) return;
    el.playbackRate = playbackRate;
    if (!hasSeekedInitialRef.current) {
      el.currentTime = clip.s;
      hasSeekedInitialRef.current = true;
      setRelTime(0);
    }
  };

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (!el || !clip) return;
    const cur = el.currentTime;
    const duration = clip.e - clip.s;
    if (cur >= clip.e) {
      el.pause();
      el.currentTime = clip.e;
      setRelTime(duration);
      setIsPlaying(false);
      setIsFinishedClip(true);
    } else {
      setRelTime(Math.max(0, cur - clip.s));
    }
  };

  const handleAudioError = () => {
    if (!clip) return;
    if (!usedProxy) {
      setUsedProxy(true);
      hasSeekedInitialRef.current = false;
      setAudioSrc(`/api/proxy?url=${encodeURIComponent(clip.a)}`);
    } else {
      setIsPlaying(false);
      setAudioError(true);
    }
  };

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !clip || audioError) return;

    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
      return;
    }

    if (isFinishedClip || el.currentTime >= clip.e - 0.1 || el.currentTime < clip.s - 0.5) {
      el.currentTime = clip.s;
      setRelTime(0);
      setIsFinishedClip(false);
    }

    try {
      await el.play();
      setIsPlaying(true);
    } catch {
      handleAudioError();
    }
  };

  const seekRelative = (delta: number) => {
    const el = audioRef.current;
    if (!el || !clip) return;
    const clipLen = clip.e - clip.s;
    const nextRel = Math.max(0, Math.min(clipLen, relTime + delta));
    el.currentTime = clip.s + nextRel;
    setRelTime(nextRel);
    if (nextRel < clipLen - 0.2) {
      setIsFinishedClip(false);
    }
  };

  const handleScrub = (value: number) => {
    const el = audioRef.current;
    if (!el || !clip) return;
    const clipLen = clip.e - clip.s;
    const nextRel = Math.max(0, Math.min(clipLen, value));
    el.currentTime = clip.s + nextRel;
    setRelTime(nextRel);
    if (nextRel < clipLen - 0.2) {
      setIsFinishedClip(false);
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setPlaybackRate(next);
  };

  const retryAudio = () => {
    if (!clip) return;
    setAudioError(false);
    setUsedProxy(false);
    hasSeekedInitialRef.current = false;
    setAudioSrc(clip.a);
    setRelTime(0);
    setIsFinishedClip(false);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-main flex flex-col items-center justify-center p-6 text-text-main">
        <div className="w-10 h-10 border-4 border-accent-main border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-bold uppercase tracking-widest text-text-muted">Carregando trecho...</p>
      </div>
    );
  }

  if (!clip) {
    return (
      <div className="min-h-screen bg-bg-main flex flex-col items-center justify-center p-6 text-center text-text-main">
        <div className="w-16 h-16 rounded-2xl bg-red-500/10 text-red-400 flex items-center justify-center mb-5 border border-red-500/20">
          <AlertCircle size={30} />
        </div>
        <h1 className="text-2xl font-black mb-2">Trecho inválido ou corrompido</h1>
        <p className="text-sm text-text-muted max-w-sm mb-8 leading-relaxed">
          Não foi possível ler os dados deste link de trecho. Peça para enviarem o link novamente ou explore podcasts no PodFlow.
        </p>
        <button
          onClick={onGoHome}
          className="px-6 py-3.5 rounded-xl bg-accent-main text-accent-text text-xs font-black uppercase tracking-wider shadow-lg hover:scale-105 active:scale-95 transition-all"
        >
          Abrir PodFlow
        </button>
      </div>
    );
  }

  const clipDuration = clip.e - clip.s;
  const pct = clipDuration > 0 ? Math.min(100, (relTime / clipDuration) * 100) : 0;
  const artwork = clip.img || '/icon-512.png';

  return (
    <div className="min-h-screen bg-bg-main text-text-main relative overflow-hidden flex flex-col justify-between p-5 sm:p-8 pt-safe pb-safe">
      {/* Ambient Blurred Backdrop */}
      <div className="fixed inset-0 pointer-events-none z-0">
        <img
          src={artwork}
          alt=""
          className="w-full h-full object-cover blur-3xl opacity-20 scale-125"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-bg-main/50 via-bg-main/85 to-bg-main" />
      </div>

      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        preload="metadata"
        onLoadedMetadata={handleLoadedMetadata}
        onTimeUpdate={handleTimeUpdate}
        onError={handleAudioError}
        onEnded={() => {
          setIsPlaying(false);
          setIsFinishedClip(true);
          setRelTime(clipDuration);
        }}
      />

      {/* Top Brand Header */}
      <header className="relative z-10 max-w-md mx-auto w-full flex items-center justify-between mb-6">
        <button
          onClick={onGoHome}
          className="flex items-center gap-2 text-text-main hover:text-accent-main transition-colors"
        >
          <div className="w-8 h-8 rounded-lg bg-accent-main/20 text-accent-main flex items-center justify-center">
            <Headphones size={16} />
          </div>
          <span className="font-black text-sm tracking-tight">PodFlow</span>
        </button>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-accent-main/15 border border-accent-main/25 text-accent-main text-[10px] font-black uppercase tracking-wider">
          <Scissors size={11} />
          Trecho Compartilhado
        </span>
      </header>

      {/* Main Clip Card */}
      <motion.main
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative z-10 max-w-md mx-auto w-full bg-bg-surface/90 backdrop-blur-2xl border border-white/10 rounded-3xl p-6 shadow-[0_30px_80px_rgba(0,0,0,0.6)]"
      >
        {/* Artwork + Episode Info */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="relative w-44 h-44 sm:w-48 sm:h-48 rounded-2xl overflow-hidden shadow-2xl border border-white/10 mb-5 bg-bg-main">
            <img
              src={artwork}
              alt={clip.t}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            {isPlaying && (
              <div className="absolute inset-0 bg-accent-main/15 flex items-end justify-end p-3">
                <div className="flex gap-1 items-end h-5 bg-black/50 backdrop-blur-sm px-2 py-1 rounded-lg">
                  <div className="w-1 bg-accent-main animate-[music-bar_0.6s_ease-in-out_infinite]" />
                  <div className="w-1 bg-accent-main animate-[music-bar_0.8s_ease-in-out_infinite]" />
                  <div className="w-1 bg-accent-main animate-[music-bar_0.7s_ease-in-out_infinite]" />
                </div>
              </div>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-accent-main mb-2">
            {formatClipTime(clip.s)} – {formatClipTime(clip.e)} • {formatClipDurationLabel(clipDuration)}
          </span>
          <h1 className="text-xl sm:text-2xl font-black leading-tight tracking-tight text-text-main line-clamp-2 mb-1.5">
            {clip.t}
          </h1>
          <p className="text-xs font-bold text-text-muted uppercase tracking-wider">
            {clip.p}
          </p>
        </div>

        {/* Sender Note */}
        {clip.n && (
          <div className="mb-6 p-3.5 rounded-2xl bg-bg-main/60 border border-white/5 text-center">
            <p className="text-sm text-text-main/90 italic leading-relaxed">
              &ldquo;{clip.n}&rdquo;
            </p>
          </div>
        )}

        {/* Audio Error Banner */}
        {audioError && (
          <div className="mb-5 p-3 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-between gap-3 text-xs text-red-400">
            <span className="flex items-center gap-2">
              <AlertCircle size={14} className="shrink-0" />
              Erro ao carregar áudio.
            </span>
            <button
              onClick={retryAudio}
              className="px-2.5 py-1 rounded-lg bg-red-500/20 text-red-300 font-bold hover:bg-red-500/30"
            >
              Tentar de novo
            </button>
          </div>
        )}

        {/* Restricted Progress Bar (0 -> clipDuration) */}
        <div className="mb-6">
          <div className="relative h-6 flex items-center mb-1.5 group">
            <input
              type="range"
              min={0}
              max={clipDuration}
              step={0.1}
              value={relTime}
              onChange={(e) => handleScrub(Number(e.target.value))}
              aria-label="Progresso do trecho"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-20"
            />
            <div className="w-full h-2.5 bg-white/10 rounded-full overflow-hidden">
              <div
                className="h-full bg-accent-main transition-all duration-100"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div
              className="absolute w-4 h-4 rounded-full bg-accent-main shadow-lg ring-2 ring-white/30 pointer-events-none"
              style={{ left: `calc(${pct}% - 8px)` }}
            />
          </div>
          <div className="flex justify-between text-[10px] font-black font-mono text-text-muted">
            <span>{formatClipTime(relTime)}</span>
            <span>{isFinishedClip ? 'Trecho concluído' : formatClipTime(clipDuration)}</span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="flex items-center justify-center gap-4 mb-6">
          <button
            onClick={() => seekRelative(-5)}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-black text-text-muted hover:text-text-main transition-colors"
            title="Voltar 5s"
          >
            -5s
          </button>

          <button
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pausar trecho' : isFinishedClip ? 'Ouvir novamente' : 'Reproduzir trecho'}
            className="w-16 h-16 rounded-full bg-accent-main text-accent-text flex items-center justify-center shadow-xl hover:scale-105 active:scale-95 transition-all"
          >
            {isPlaying ? (
              <Pause size={26} fill="currentColor" />
            ) : isFinishedClip ? (
              <RotateCcw size={24} />
            ) : (
              <Play size={26} fill="currentColor" className="ml-0.5" />
            )}
          </button>

          <button
            onClick={() => seekRelative(5)}
            className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-[11px] font-black text-text-muted hover:text-text-main transition-colors"
            title="Avançar 5s"
          >
            +5s
          </button>
        </div>

        {/* Speed Toggle & Replay label */}
        <div className="flex items-center justify-center gap-2 mb-6">
          <button
            onClick={cycleSpeed}
            className={clsx(
              'inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all border',
              playbackRate !== 1
                ? 'bg-accent-main/15 text-accent-main border-accent-main/30'
                : 'bg-white/5 text-text-muted border-white/5 hover:text-text-main'
            )}
          >
            <FastForward size={12} />
            {playbackRate}x
          </button>
          {isFinishedClip && (
            <button
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-white/10 text-text-main hover:bg-white/15 transition-all"
            >
              <RotateCcw size={12} />
              Ouvir novamente
            </button>
          )}
        </div>

        {/* CTAs */}
        <div className="space-y-2.5">
          <button
            onClick={() => onOpenFullEpisode(clip, isFinishedClip ? clip.e : clip.s)}
            className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-accent-main text-accent-text text-xs font-black uppercase tracking-wider shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all"
          >
            Ouvir episódio completo no PodFlow
            <ArrowRight size={15} />
          </button>
          <button
            onClick={onGoHome}
            className="w-full py-2.5 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-text-muted hover:text-text-main text-[11px] font-bold uppercase tracking-wider transition-all"
          >
            Explorar PodFlow
          </button>
        </div>
      </motion.main>

      <footer className="relative z-10 max-w-md mx-auto w-full text-center mt-6">
        <p className="text-[10px] font-bold text-text-muted/70 uppercase tracking-widest">
          Compartilhado via PodFlow
        </p>
      </footer>
    </div>
  );
}
