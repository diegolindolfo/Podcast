import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { extractInboxEpisodes, filterInboxEpisodes } from '../src/services/inbox';
import { Podcast } from '../src/types';

const podcastA: Podcast = {
  collectionId: 1,
  collectionName: 'Pod A',
  artistName: 'Host A',
  artworkUrl600: 'https://example.com/a.jpg',
  feedUrl: 'https://example.com/a.xml',
};

const podcastB: Podcast = {
  collectionId: 2,
  collectionName: 'Pod B',
  artistName: 'Host B',
  artworkUrl600: 'https://example.com/b.jpg',
  feedUrl: 'https://example.com/b.xml',
};

describe('Inbox Service', () => {
  test('extractInboxEpisodes agrega múltiplos episódios por podcast, deduplica e ordena do mais novo ao mais antigo', () => {
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);
    const day = 24 * 60 * 60 * 1000;

    const episodes = extractInboxEpisodes(
      [
        {
          podcast: podcastA,
          items: [
            { guid: 'a1', title: 'A1', pubDate: new Date(now - 1 * day).toISOString(), enclosure: { url: 'https://example.com/a1.mp3' } },
            { guid: 'a2', title: 'A2', pubDate: new Date(now - 3 * day).toISOString(), enclosure: { url: 'https://example.com/a2.mp3' } },
            { guid: 'a-no-audio', title: 'Sem audio', pubDate: new Date(now).toISOString() },
            { guid: 'a3', title: 'A3', pubDate: new Date(now - 10 * day).toISOString(), enclosure: { url: 'https://example.com/a3.mp3' } },
          ],
        },
        {
          podcast: podcastB,
          items: [
            { guid: 'b1', title: 'B1', pubDate: new Date(now - 2 * day).toISOString(), enclosure: { url: 'https://example.com/b1.mp3' } },
            { guid: 'a1', title: 'Dup A1', pubDate: new Date(now - 1 * day).toISOString(), enclosure: { url: 'https://example.com/a1.mp3' } },
          ],
        },
      ],
      2
    );

    assert.deepEqual(episodes.map((e) => e.id), ['a1', 'b1', 'a2']);
    assert.equal(episodes[0].feedUrl, 'https://example.com/a.xml');
  });

  test('filterInboxEpisodes aplica filtros de status, período e podcast', () => {
    const now = Date.UTC(2026, 11, 26, 12, 0, 0);
    const day = 24 * 60 * 60 * 1000;

    const episodes = extractInboxEpisodes([
      {
        podcast: podcastA,
        items: [
          { guid: 'recent-unheard', title: 'Recent Unheard', pubDate: new Date(now - 2 * day).toISOString(), enclosure: { url: 'https://example.com/1.mp3' } },
          { guid: 'recent-inprog', title: 'In Progress', pubDate: new Date(now - 4 * day).toISOString(), enclosure: { url: 'https://example.com/2.mp3' } },
          { guid: 'recent-done', title: 'Done', pubDate: new Date(now - 1 * day).toISOString(), enclosure: { url: 'https://example.com/3.mp3' } },
          { guid: 'mid-unheard', title: '15d Unheard', pubDate: new Date(now - 15 * day).toISOString(), enclosure: { url: 'https://example.com/4.mp3' } },
          { guid: 'old-unheard', title: '60d Unheard', pubDate: new Date(now - 60 * day).toISOString(), enclosure: { url: 'https://example.com/5.mp3' } },
        ],
      },
      {
        podcast: podcastB,
        items: [
          { guid: 'b-recent', title: 'B Recent', pubDate: new Date(now - 3 * day).toISOString(), enclosure: { url: 'https://example.com/b.mp3' } },
        ],
      },
    ]);

    const finishedAt = { 'recent-done': now };
    const savedProgress = { 'recent-inprog': 120 };

    const unheard7d = filterInboxEpisodes(episodes, {
      status: 'unheard',
      timeframe: '7d',
      podcastId: 'all',
      savedProgress,
      finishedAt,
      now,
    });
    assert.deepEqual(unheard7d.map((e) => e.id), ['recent-unheard', 'b-recent', 'recent-inprog']);

    const inProgress = filterInboxEpisodes(episodes, {
      status: 'in_progress',
      timeframe: 'all',
      podcastId: 'all',
      savedProgress,
      finishedAt,
      now,
    });
    assert.deepEqual(inProgress.map((e) => e.id), ['recent-inprog']);

    const podA30d = filterInboxEpisodes(episodes, {
      status: 'unheard',
      timeframe: '30d',
      podcastId: 1,
      savedProgress,
      finishedAt,
      now,
    });
    assert.deepEqual(podA30d.map((e) => e.id), ['recent-unheard', 'recent-inprog', 'mid-unheard']);

    const all = filterInboxEpisodes(episodes, {
      status: 'all',
      timeframe: 'all',
      podcastId: 'all',
      savedProgress,
      finishedAt,
      now,
    });
    assert.equal(all.length, 6);
  });
});
