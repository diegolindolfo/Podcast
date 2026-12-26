import { useState, useMemo } from 'react';
import { motion } from 'motion/react';
import { Scissors, ChevronDown, Play, Pause, Share2, Link2, Check, Bookmark, AlertCircle } from 'lucide-react';
import { Chapter, Episode, SharedClip } from '../types';
import {
  MAX_CLIP_DURATION,
  MAX_NOTE_LEN,
  MIN_CLIP_DURATION,
  buildClipShareText,
  buildClipShareUrl,
  formatClipDurationLabel,
  validateClipRange,
} from '../services/clips';
import { formatClipTime } from '../utils';
import { clsx } from 'clsx';

interface ClipEditorDrawerProps {
  episode: Episode;
  currentTime: number;
  duration: number;
  chapters: Chapter[];
  currentChapter: Chapter | null;
  isPreviewPlaying: boolean;
  previewPosition: number;
  onStartPreview: (start: number, end: number) => void;
  onStopPreview: () => void;
  onClose: () => void;
}

export function ClipEditorDrawer({
  episode,
  currentTime,
  duration,
  chapters,
  currentChapter,
  isPreviewPlaying,
  previewPosition,
  onStartPreview,
  onStopPreview,
  onClose,
}: ClipEditorDrawerProps) {
  const maxDur = useMemo(() => {
    const raw = duration && isFinite(duration) && duration >= MIN_CLIP_DURATION
      ? Math.floor(duration)
      : Math.max(MIN_CLIP_DURATION + 30, Math.floor(currentTime) + 60);
    return raw;
  }, [duration, currentTime]);

  const initialRange = useMemo(() => {
    const nowSec = Math.max(0, Math.floor(currentTime));
    const defaultStart = Math.max(0, nowSec - 30);
    const defaultEnd = Math.min(maxDur, defaultStart + 45);
    return validateClipRange(defaultStart, defaultEnd, maxDur);
  }, [currentTime, maxDur]);

  const [start, setStart] = useState(initialRange.start);
  const [end, setEnd] = useState(initialRange.end);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const clipLength = end - start;

  const chapterPresetRange = useMemo(() => {
    if (!currentChapter) return null;
    const chapStart = Math.max(0, Math.floor(currentChapter.startTime));
    let chapEnd = currentChapter.endTime;
    if (chapEnd === undefined) {
      const idx = chapters.indexOf(currentChapter);
      if (idx >= 0 && idx + 1 < chapters.length) {
        chapEnd = chapters[idx + 1].startTime;
      } else {
        chapEnd = maxDur;
      }
    }
    const len = Math.floor(chapEnd) - chapStart;
    if (len < MIN_CLIP_DURATION || len > MAX_CLIP_DURATION) return null;
    return validateClipRange(chapStart, Math.floor(chapEnd), maxDur);
  }, [currentChapter, chapters, maxDur]);

  const showFeedback = (text: string, type: 'success' | 'error' = 'success') => {
    setFeedback({ text, type });
    setTimeout(() => setFeedback(null), 2500);
  };

  const applyRange = (nextStart: number, nextEnd: number) => {
    const validated = validateClipRange(nextStart, nextEnd, maxDur);
    setStart(validated.start);
    setEnd(validated.end);
  };

  const adjustStart = (delta: number) => {
    const rawStart = Math.max(0, Math.min(start + delta, end - MIN_CLIP_DURATION));
    let nextEnd = end;
    if (nextEnd - rawStart > MAX_CLIP_DURATION) {
      nextEnd = rawStart + MAX_CLIP_DURATION;
    }
    applyRange(rawStart, nextEnd);
  };

  const adjustEnd = (delta: number) => {
    const rawEnd = Math.min(maxDur, Math.max(end + delta, start + MIN_CLIP_DURATION));
    let nextStart = start;
    if (rawEnd - nextStart > MAX_CLIP_DURATION) {
      nextStart = rawEnd - MAX_CLIP_DURATION;
    }
    applyRange(nextStart, rawEnd);
  };

  const applyDurationPreset = (presetSeconds: number) => {
    const clampedLen = Math.min(presetSeconds, MAX_CLIP_DURATION, maxDur);
    let nextEnd = start + clampedLen;
    let nextStart = start;
    if (nextEnd > maxDur) {
      nextEnd = maxDur;
      nextStart = Math.max(0, nextEnd - clampedLen);
    }
    applyRange(nextStart, nextEnd);
  };

  const buildClipObject = (): SharedClip => {
    const artwork = episode.episodeArtwork || episode.podcastArtwork;
    const clip: SharedClip = {
      v: 1,
      s: start,
      e: end,
      a: episode.audioUrl,
      t: episode.title,
      p: episode.podcastName,
    };
    if (artwork) clip.img = artwork;
    if (note.trim()) clip.n = note.trim().slice(0, MAX_NOTE_LEN);
    if (episode.podcastId) clip.pid = episode.podcastId;
    if (episode.id) clip.eid = episode.id;
    if (episode.feedUrl) clip.f = episode.feedUrl;
    if (duration && isFinite(duration) && duration > 0) clip.d = Math.floor(duration);
    return clip;
  };

  const copyToClipboard = async (text: string) => {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.focus();
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
  };

  const handleCopyLink = async () => {
    try {
      const clip = buildClipObject();
      const url = await buildClipShareUrl(clip);
      await copyToClipboard(url);
      setCopied(true);
      showFeedback('Link do trecho copiado!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showFeedback('Não foi possível gerar o link.', 'error');
    }
  };

  const handleShare = async () => {
    setSharing(true);
    try {
      const clip = buildClipObject();
      const url = await buildClipShareUrl(clip);
      const text = buildClipShareText(clip);

      if (typeof navigator.share === 'function') {
        try {
          await navigator.share({
            title: `${clip.t} (${formatClipTime(clip.s)} – ${formatClipTime(clip.e)})`,
            text,
            url,
          });
          showFeedback('Trecho compartilhado!');
          return;
        } catch (err: any) {
          if (err?.name === 'AbortError') return;
        }
      }

      await copyToClipboard(url);
      setCopied(true);
      showFeedback('Link copiado para compartilhar!');
      setTimeout(() => setCopied(false), 2500);
    } catch {
      showFeedback('Erro ao compartilhar trecho.', 'error');
    } finally {
      setSharing(false);
    }
  };

  const startPct = maxDur > 0 ? Math.min(100, (start / maxDur) * 100) : 0;
  const endPct = maxDur > 0 ? Math.min(100, (end / maxDur) * 100) : 100;
  const previewPct =
    maxDur > 0 ? Math.min(100, Math.max(0, (previewPosition / maxDur) * 100)) : startPct;

  return (
    <motion.div
      initial={{ opacity: 0, y: 100 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 100 }}
      role="dialog"
      aria-modal="true"
      aria-label="Criar trecho compartilhável"
      className="fixed inset-x-0 bottom-0 top-14 bg-bg-surface/95 backdrop-blur-2xl rounded-t-3xl border-t border-white/10 p-6 flex flex-col z-50 max-w-lg mx-auto"
    >
      {/* Header */}
      <div className="flex items-center justify-between mb-4 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-accent-main/15 text-accent-main flex items-center justify-center shrink-0">
            <Scissors size={16} />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-black uppercase tracking-wider text-text-main">
              Compartilhar Trecho
            </h3>
            <p className="text-[11px] text-text-muted truncate">
              {episode.title}
            </p>
          </div>
        </div>
        <button
          onClick={onClose}
          aria-label="Fechar editor de trecho"
          className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center text-text-muted hover:text-text-main shrink-0"
        >
          <ChevronDown size={18} />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto space-y-5 pr-0.5">
        {/* Feedback toast */}
        {feedback && (
          <div
            className={clsx(
              'flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-bold border',
              feedback.type === 'success'
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                : 'bg-red-500/10 text-red-400 border-red-500/20'
            )}
          >
            {feedback.type === 'success' ? <Check size={14} /> : <AlertCircle size={14} />}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Selected Interval Summary & Visual Bar */}
        <div className="bg-bg-main/60 border border-white/5 rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-mono font-bold text-text-main">
              <span>{formatClipTime(start)}</span>
              <span className="text-text-muted">–</span>
              <span>{formatClipTime(end)}</span>
            </div>
            <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-accent-main/15 text-accent-main">
              {formatClipDurationLabel(clipLength)}
            </span>
          </div>

          {/* Visual Timeline */}
          <div className="relative h-3 w-full bg-white/10 rounded-full overflow-hidden">
            <div
              className="absolute top-0 bottom-0 bg-accent-main/70 rounded-full transition-all duration-150"
              style={{ left: `${startPct}%`, width: `${Math.max(1, endPct - startPct)}%` }}
            />
            {isPreviewPlaying && (
              <div
                className="absolute top-0 bottom-0 w-1 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                style={{ left: `${previewPct}%` }}
              />
            )}
          </div>

          {/* Presets */}
          <div className="flex flex-wrap gap-2 pt-1">
            {[
              { label: '30s', sec: 30 },
              { label: '1 min', sec: 60 },
              { label: '2 min', sec: 120 },
            ].map((preset) => (
              <button
                key={preset.label}
                onClick={() => applyDurationPreset(preset.sec)}
                className={clsx(
                  'px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all border',
                  clipLength === preset.sec
                    ? 'bg-accent-main text-accent-text border-accent-main'
                    : 'bg-white/5 text-text-muted hover:text-text-main border-white/5'
                )}
              >
                {preset.label}
              </button>
            ))}
            {chapterPresetRange && currentChapter && (
              <button
                onClick={() => applyRange(chapterPresetRange.start, chapterPresetRange.end)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider bg-accent-main/15 text-accent-main border border-accent-main/25 hover:bg-accent-main/25 transition-all max-w-full"
              >
                <Bookmark size={11} className="shrink-0" />
                <span className="truncate">Capítulo atual</span>
              </button>
            )}
          </div>
        </div>

        {/* Fine-tune Start & End */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Start Control */}
          <div className="bg-bg-main/50 border border-white/5 rounded-2xl p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Início
              </span>
              <button
                onClick={() => applyRange(Math.floor(currentTime), Math.max(end, Math.floor(currentTime) + MIN_CLIP_DURATION))}
                className="text-[10px] font-bold text-accent-main hover:underline"
              >
                Agora ({formatClipTime(currentTime)})
              </button>
            </div>
            <div className="text-center font-mono text-xl font-black text-text-main mb-2.5">
              {formatClipTime(start)}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  onClick={() => adjustStart(delta)}
                  className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-bold text-text-main transition-colors"
                >
                  {delta > 0 ? `+${delta}s` : `${delta}s`}
                </button>
              ))}
            </div>
          </div>

          {/* End Control */}
          <div className="bg-bg-main/50 border border-white/5 rounded-2xl p-3.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                Fim
              </span>
              <button
                onClick={() => applyRange(Math.min(start, Math.max(0, Math.floor(currentTime) - MIN_CLIP_DURATION)), Math.floor(currentTime))}
                className="text-[10px] font-bold text-accent-main hover:underline"
              >
                Agora ({formatClipTime(currentTime)})
              </button>
            </div>
            <div className="text-center font-mono text-xl font-black text-text-main mb-2.5">
              {formatClipTime(end)}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[-5, -1, 1, 5].map((delta) => (
                <button
                  key={delta}
                  onClick={() => adjustEnd(delta)}
                  className="py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-bold text-text-main transition-colors"
                >
                  {delta > 0 ? `+${delta}s` : `${delta}s`}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Preview Button */}
        <button
          onClick={() => {
            if (isPreviewPlaying) {
              onStopPreview();
            } else {
              onStartPreview(start, end);
            }
          }}
          className={clsx(
            'w-full flex items-center justify-center gap-2 py-3 rounded-xl text-xs font-black uppercase tracking-wider transition-all border',
            isPreviewPlaying
              ? 'bg-accent-main/20 text-accent-main border-accent-main/40'
              : 'bg-white/5 hover:bg-white/10 text-text-main border-white/10'
          )}
        >
          {isPreviewPlaying ? (
            <>
              <Pause size={15} fill="currentColor" />
              Pausar prévia ({formatClipTime(Math.max(0, previewPosition - start))} / {formatClipTime(clipLength)})
            </>
          ) : (
            <>
              <Play size={15} fill="currentColor" />
              Ouvir prévia do trecho ({formatClipDurationLabel(clipLength)})
            </>
          )}
        </button>

        {/* Optional Note */}
        <div>
          <div className="flex items-center justify-between mb-1.5 px-1">
            <label htmlFor="clip-note-input" className="text-[10px] font-black uppercase tracking-widest text-text-muted">
              Comentário opcional
            </label>
            <span className="text-[10px] font-bold text-text-muted">
              {note.length}/{MAX_NOTE_LEN}
            </span>
          </div>
          <textarea
            id="clip-note-input"
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, MAX_NOTE_LEN))}
            maxLength={MAX_NOTE_LEN}
            rows={2}
            placeholder="Ex: Ouve essa parte incrível!"
            className="w-full rounded-xl bg-bg-main/60 border border-white/10 px-3.5 py-2.5 text-sm text-text-main placeholder:text-text-muted/60 focus:outline-none focus:border-accent-main resize-none"
          />
        </div>

        <p className="text-[10px] text-text-muted text-center">
          Trechos de 5s até 10 min • Link stateless com prévia automática no WhatsApp e Telegram.
        </p>
      </div>

      {/* Action Buttons */}
      <div className="pt-4 mt-2 border-t border-white/10 grid grid-cols-3 gap-2.5 shrink-0">
        <button
          onClick={handleCopyLink}
          className="col-span-1 flex items-center justify-center gap-1.5 py-3.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-text-main text-[11px] font-black uppercase tracking-wider transition-all"
        >
          {copied ? <Check size={15} className="text-emerald-400" /> : <Link2 size={15} />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
        <button
          onClick={handleShare}
          disabled={sharing}
          className="col-span-2 flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-accent-main text-accent-text text-xs font-black uppercase tracking-wider shadow-lg hover:scale-[1.02] active:scale-[0.98] transition-all disabled:opacity-60"
        >
          <Share2 size={16} />
          Compartilhar Trecho
        </button>
      </div>
    </motion.div>
  );
}
