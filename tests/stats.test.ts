import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  EMPTY_LISTENING_STATS,
  calculateStreaks,
  computeListeningDelta,
  formatListeningTotal,
  getLast7DaysActivity,
  getTopPodcasts,
  mergeListeningSession,
  recordCompletedEpisodeStat,
} from '../src/services/stats';

describe('Listening Stats Service', () => {
  test('computeListeningDelta valida reprodução real e descarta seeks/pausas', () => {
    assert.deepEqual(computeListeningDelta(2, 2, 1), {
      realSeconds: 2,
      mediaSeconds: 2,
      timeSavedSeconds: 0,
    });

    assert.deepEqual(computeListeningDelta(2, 4, 2), {
      realSeconds: 2,
      mediaSeconds: 4,
      timeSavedSeconds: 2,
    });

    assert.equal(computeListeningDelta(1, 120, 1), null); // forward seek
    assert.equal(computeListeningDelta(1, -15, 1), null); // backward seek
    assert.equal(computeListeningDelta(30, 1, 1), null);  // long pause gap
    assert.equal(computeListeningDelta(0, 1, 1), null);
  });

  test('mergeListeningSession agrega totais, podcasts, dias e mantém últimos 365 dias', () => {
    let stats = EMPTY_LISTENING_STATS;
    for (let i = 0; i < 370; i++) {
      const d = new Date(Date.UTC(2025, 0, 1 + i));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      stats = mergeListeningSession(stats, {
        podcastId: 10,
        podcastName: 'DevCast',
        podcastArtwork: 'https://example.com/dev.jpg',
        realSeconds: 60,
        mediaSeconds: 90,
        dateKey: key,
      });
    }

    assert.equal(Object.keys(stats.dailySeconds).length, 365);
    assert.equal(stats.totalRealSeconds, 370 * 60);
    assert.equal(stats.totalMediaSeconds, 370 * 90);
    assert.equal(stats.totalTimeSavedSeconds, 370 * 30);
    assert.equal(stats.byPodcast[10].realSeconds, 370 * 60);

    stats = recordCompletedEpisodeStat(stats, {
      podcastId: 10,
      podcastName: 'DevCast',
      podcastArtwork: 'https://example.com/dev.jpg',
    });
    assert.equal(stats.episodesCompleted, 1);
    assert.equal(stats.byPodcast[10].episodesFinished, 1);
  });

  test('calculateStreaks calcula sequência atual, ontem vivo, quebra e recorde', () => {
    assert.deepEqual(
      calculateStreaks(
        {
          '2026-12-20': 120,
          '2026-12-21': 120,
          '2026-12-22': 120,
          '2026-12-23': 120,
          '2026-12-25': 120,
          '2026-12-26': 30, // below 60s threshold
        },
        '2026-12-26'
      ),
      { currentStreak: 1, longestStreak: 4 } // yesterday still alive
    );

    assert.deepEqual(
      calculateStreaks(
        {
          '2026-12-24': 120,
          '2026-12-25': 120,
          '2026-12-26': 180,
        },
        '2026-12-26'
      ),
      { currentStreak: 3, longestStreak: 3 }
    );

    assert.deepEqual(
      calculateStreaks({ '2026-12-20': 120 }, '2026-12-26'),
      { currentStreak: 0, longestStreak: 1 }
    );
  });

  test('getLast7DaysActivity, getTopPodcasts e formatListeningTotal', () => {
    const now = new Date(2026, 11, 26, 12, 0, 0);
    const activity = getLast7DaysActivity({ '2026-12-26': 900, '2026-12-25': 300 }, now);
    assert.equal(activity.length, 7);
    assert.equal(activity[6].label, 'Hoje');
    assert.equal(activity[6].isToday, true);
    assert.equal(activity[6].minutes, 15);
    assert.equal(activity[5].minutes, 5);

    const top = getTopPodcasts({
      1: { podcastId: 1, podcastName: 'P1', podcastArtwork: '', realSeconds: 100, mediaSeconds: 100, episodesFinished: 0 },
      2: { podcastId: 2, podcastName: 'P2', podcastArtwork: '', realSeconds: 500, mediaSeconds: 700, episodesFinished: 2 },
      3: { podcastId: 3, podcastName: 'P3', podcastArtwork: '', realSeconds: 0, mediaSeconds: 0, episodesFinished: 0 },
    }, 5);
    assert.deepEqual(top.map((p) => p.podcastId), [2, 1]);

    assert.equal(formatListeningTotal(0), '0 min');
    assert.equal(formatListeningTotal(30), '< 1 min');
    assert.equal(formatListeningTotal(2700), '45 min');
    assert.equal(formatListeningTotal(7200), '2h');
    assert.equal(formatListeningTotal(12000), '3h 20m');
    assert.equal(formatListeningTotal(360000), '100h');
  });
});
