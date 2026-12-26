import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bytesToBase64Url,
  decodeClipPayload,
  encodeClipPayload,
  validateClipRange,
} from '../src/services/clips';
import {
  decodeClipParam,
  isPreviewBotUserAgent,
  renderClipOgHtml,
} from '../api/index';
import { SharedClip } from '../src/types';

describe('Clip Sharing & Open Graph', () => {
  test('validateClipRange aplica clamping e limites de 5s a 600s', () => {
    assert.deepEqual(validateClipRange(-10, 2, 120), { start: 0, end: 5 });
    assert.deepEqual(validateClipRange(10, 900, 1200), { start: 10, end: 610 });
    assert.deepEqual(validateClipRange(118, 125, 120), { start: 115, end: 120 });
    assert.deepEqual(validateClipRange(30, 75, 3600), { start: 30, end: 75 });
  });

  test('round-trip encodeClipPayload <-> decodeClipPayload (simples e completo)', async () => {
    const simple: SharedClip = {
      v: 1,
      s: 120,
      e: 165,
      a: 'https://cdn.example.com/ep1.mp3',
      t: 'Episódio 1',
      p: 'Podcast Brasil',
    };

    const tokenSimple = await encodeClipPayload(simple);
    assert.ok(tokenSimple.startsWith('z.') || tokenSimple.startsWith('j.'));
    const decodedSimple = await decodeClipPayload(tokenSimple);
    assert.deepEqual(decodedSimple, simple);

    const rich: SharedClip = {
      v: 1,
      s: 750,
      e: 840,
      a: 'https://cdn.example.com/episodio-especial.mp3?token=abc',
      t: 'A Revolução da IA no Brasil — Capítulo Especial com Convidados',
      p: 'Café & Código',
      img: 'https://cdn.example.com/capa.jpg',
      n: 'Ouve essa parte incrível! 🚀 É pura genialidade sobre como o áudio funciona.',
      pid: 98765,
      eid: 'guid-ep-42',
      f: 'https://cdn.example.com/feed.xml',
      d: 3600,
    };

    const tokenRich = await encodeClipPayload(rich);
    const decodedRich = await decodeClipPayload(tokenRich);
    assert.deepEqual(decodedRich, rich);

    // Also test explicit uncompressed j. token
    const plainToken = `j.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(simple)))}`;
    assert.deepEqual(await decodeClipPayload(plainToken), simple);
  });

  test('compatibilidade cruzada: encodeClipPayload decodificado por decodeClipParam (api/index.ts)', async () => {
    const clip: SharedClip = {
      v: 1,
      s: 60,
      e: 135,
      a: 'https://cdn.example.com/audio.mp3',
      t: 'Episódio sobre Café & Código',
      p: 'DevCast Brasil',
      img: 'https://cdn.example.com/art.png',
      n: 'Escuta esse insight aqui! 🎙️',
      pid: 42,
      eid: 'ep-42',
      f: 'https://cdn.example.com/feed.xml',
      d: 1800,
    };

    const token = await encodeClipPayload(clip);
    const serverDecoded = decodeClipParam(token);
    assert.deepEqual(serverDecoded, clip);

    const plainToken = `j.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(clip)))}`;
    assert.deepEqual(decodeClipParam(plainToken), clip);
  });

  test('rejeita URLs inseguras e durações inválidas', async () => {
    const base = { v: 1, s: 10, e: 40, t: 'Ok', p: 'Pod' };
    for (const badUrl of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd']) {
      const badToken = `j.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify({ ...base, a: badUrl })))}`;
      assert.equal(await decodeClipPayload(badToken), null);
      assert.equal(decodeClipParam(badToken), null);
    }

    // Invalid img URL should be stripped instead of kept
    const badImgToken = `j.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
      ...base,
      a: 'https://cdn.example.com/ok.mp3',
      img: 'javascript:alert(2)',
    })))}`;
    const clientCleaned = await decodeClipPayload(badImgToken);
    const serverCleaned = decodeClipParam(badImgToken);
    assert.equal(clientCleaned?.img, undefined);
    assert.equal(serverCleaned?.img, undefined);

    // Invalid durations
    for (const [s, e] of [[10, 10], [20, 15], [10, 13], [0, 601]]) {
      const durToken = `j.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify({
        v: 1, s, e, a: 'https://cdn.example.com/ok.mp3', t: 'Ok', p: 'Pod',
      })))}`;
      assert.equal(await decodeClipPayload(durToken), null);
      assert.equal(decodeClipParam(durToken), null);
    }
  });

  test('renderClipOgHtml escapa XSS em título, podcast e nota', () => {
    const xssClip = {
      v: 1 as const,
      s: 65,
      e: 110,
      a: 'https://cdn.example.com/audio.mp3',
      t: 'Ep <script>alert("xss")</script> & Mais',
      p: 'Pod "Teste" \'A\'',
      img: 'https://cdn.example.com/cover.jpg',
      n: '<img src=x onerror=alert(1)>',
    };

    const html = renderClipOgHtml(
      xssClip,
      'https://podflow.vercel.app/clip?d=z.abc',
      'https://podflow.vercel.app'
    );

    assert.ok(!html.includes('<script>'));
    assert.ok(!html.includes('<img src=x onerror='));
    assert.ok(html.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; Mais'));
    assert.ok(html.includes('Pod &quot;Teste&quot; &#39;A&#39;'));
    assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
    assert.ok(html.includes('og:title'));
    assert.ok(html.includes('og:description'));
    assert.ok(html.includes('og:image'));
    assert.ok(html.includes('1:05 – 1:50'));
  });

  test('isPreviewBotUserAgent detecta crawlers de prévia e ignora navegadores comuns', () => {
    for (const ua of [
      'WhatsApp/2.23.20.0',
      'TelegramBot (like TwitterBot)',
      'Twitterbot/1.0',
      'facebookexternalhit/1.1',
      'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)',
      'Slackbot-LinkExpanding 1.0',
      'Mozilla/5.0 CFNetwork/1408.0.4',
    ]) {
      assert.equal(isPreviewBotUserAgent(ua), true, `Expected bot UA: ${ua}`);
    }

    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
    ]) {
      assert.equal(isPreviewBotUserAgent(ua), false, `Expected browser UA: ${ua}`);
    }
  });
});
