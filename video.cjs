'use strict';
const { setTimeout: sleep } = require('node:timers/promises');

// This is a curated choice, not a live ranking. Search still runs on Bilibili for every request.
const film = Object.freeze({
  name: '哪吒之魔童闹海',
  query: '哪吒之魔童闹海 首支预告',
  official: '电影哪吒之魔童闹海',
  trailerId: 'BV1zprUY2EGj',
  compilationId: 'BV1GWcTeeEDs',
});
function loadDriver() {
  return require('playwright').chromium;
}

function problem(code, message) {
  return Object.assign(new Error(message), { code });
}
function gateProblem(status, copy) {
  if (
    [403, 412, 429].includes(status) ||
    /访问频繁|访问被拒绝|安全验证|完成验证后|网络环境存在风险|风控校验|请完成验证|验证码验证|异常访问/.test(
      copy,
    )
  ) {
    return problem('SITE_CHECK', 'B 站要求验证或限制访问，已停止。');
  }
  if (
    /请先登录后再|登录后(才可|方可|才能|继续)(观看|播放|查看|搜索)|登录后可观看|必须登录后/.test(copy)
  ) {
    return problem('LOGIN_REQUIRED', 'B 站要求登录后继续，已停止。');
  }
  if (/视频不见了|视频已失效|视频已下架|该视频仅限|您所在的地区|版权原因无法播放/.test(copy)) {
    return problem('UNAVAILABLE', '此 B 站视频当前不可用。');
  }
  if (status >= 400) return problem('PAGE_ERROR', 'B 站页面返回 HTTP ' + status + '。');
}
async function checkPage(page, status = 200) {
  const text = await page.evaluate(
    () => document.title + '\n' + (document.body?.innerText || '').slice(0, 1600),
  );
  const gate = gateProblem(status, text);
  if (gate) throw gate;
}
async function visit(page, url) {
  const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 22000 });
  const { hostname } = new URL(page.url());
  if (!['search.bilibili.com', 'www.bilibili.com'].includes(hostname)) {
    throw problem('REDIRECT', 'B 站跳转到了其他页面，已停止。');
  }
  await checkPage(page, response?.status());
}
function selectTrailer(cards) {
  return (
    cards.find(
      (c) => c.id === film.trailerId && c.title.includes(film.name) && /预告/.test(c.title),
    ) ||
    cards.find(
      (c) =>
        c.owner.split('·')[0].trim() === film.official &&
        c.title.includes(film.name) &&
        /预告/.test(c.title) &&
        !/解析|反应|解读|混剪/.test(c.title),
    ) ||
    cards.find(
      (c) =>
        c.id === film.compilationId && c.title.includes(film.name) && c.title.includes('预告合集'),
    )
  );
}
async function readCards(page) {
  return page.locator('a[href*="/video/BV"]').evaluateAll((links) => {
    const out = new Map();
    for (const a of links) {
      const url = new URL(a.href);
      const match = url.pathname.match(
        /^\/(?:[a-z]{2}(?:-[A-Za-z]+)?\/)?video\/(BV[a-zA-Z0-9]{10})(?:\/|$)/,
      );
      if (!match || url.hostname !== 'www.bilibili.com') continue;
      const card =
        a.closest('.bili-video-card,.video-item,.bili-video-card__wrap,.video-list-item') ||
        a.parentElement;
      const h = card.querySelector('h3,[class*="info--tit"]') || a;
      const title = (h.title || h.textContent || '').trim();
      const owner = (
        card.querySelector('.bili-video-card__info--author,.up-name,a[href*="space.bilibili.com"]')
          ?.textContent || ''
      ).trim();
      if (!out.has(match[1]) || title.includes('预告'))
        out.set(match[1], { id: match[1], title, owner, href: url.origin + url.pathname });
    }
    return Array.from(out.values());
  });
}
async function findTrailer(page, report) {
  if (process.env.MOVIE_DIAGNOSTICS === '1') {
    page.on('response', (res) => {
      const u = new URL(res.url());
      if (
        (u.hostname === 'bilibili.com' || u.hostname.endsWith('.bilibili.com')) &&
        (res.request().isNavigationRequest() || u.pathname.includes('search'))
      )
        console.log('HTTP', res.status(), u.hostname, u.pathname.slice(0, 120));
    });
    page.on('requestfailed', (req) => {
      const u = new URL(req.url());
      if (req.resourceType() === 'script' || u.pathname.includes('search'))
        console.log('failed', u.hostname, req.failure()?.errorText);
    });
    page.on('pageerror', (err) => console.log('pageError', err.message.slice(0, 150)));
  }
  await visit(page, 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(film.query));
  const end = Date.now() + 14000;
  let cards = [];
  while (Date.now() < end) {
    await checkPage(page);
    cards = await readCards(page);
    const best = selectTrailer(cards);
    if (best) {
      report('found', { count: cards.length, ...best });
      return best;
    }
    if (cards.length >= 8) break;
    await sleep(450);
  }
  if (process.env.MOVIE_DIAGNOSTICS === '1') {
    const summary = await page.evaluate(() => ({
      title: document.title,
      text: document.body.innerText.slice(0, 550),
      links: document.links.length,
      paths: Array.from(document.links)
        .slice(0, 18)
        .map((a) => a.pathname.slice(0, 60)),
      frames: Array.from(document.querySelectorAll('iframe')).map((f) => f.title),
    }));
    if (!cards.length) console.log('search page', JSON.stringify(summary));
    else
      console.log(
        'matches',
        JSON.stringify(cards.filter((c) => c.title.includes('预告') || c.id === film.trailerId)),
      );
  }
  report('no_match', { count: cards.length, results: cards.slice(0, 4) });
  throw problem(
    'NOT_FOUND',
    cards.length ? '搜索结果中没有匹配的预告片。' : '未能读取到 B 站视频搜索结果。',
  );
}
async function readVideo(video) {
  return video.evaluate((v) => ({
    time: +v.currentTime.toFixed(3),
    paused: v.paused,
    ended: v.ended,
    ready: v.readyState,
    width: v.videoWidth,
    height: v.videoHeight,
    frames: v.getVideoPlaybackQuality?.().totalVideoFrames ?? null,
    error: v.error?.code ?? null,
  }));
}
function confirmed(samples) {
  return (
    samples.length >= 3 &&
    samples.every(
      (s, i, a) =>
        !s.error &&
        !s.paused &&
        !s.ended &&
        s.ready >= 2 &&
        s.width > 0 &&
        s.height > 0 &&
        (i === 0 ||
          (s.time > a[i - 1].time + 0.15 && (s.frames == null || s.frames > a[i - 1].frames))),
    ) &&
    samples.at(-1).time - samples[0].time >= 1
  );
}
async function playTrailer(page, card, report) {
  const url = card.href;
  await visit(page, url);
  const heading = page.locator('h1').first();
  const video = page
    .locator(
      '#bilibili-player video:visible, .bpx-player-video-wrap video:visible, #playerWrap video:visible, #player video:visible, .player-wrap video:visible',
    )
    .first();
  try {
    await heading.waitFor({ state: 'visible', timeout: 10000 });
    await video.waitFor({ state: 'visible', timeout: 13000 });
  } catch {
    await checkPage(page);
    report(
      'player_state',
      await page.evaluate(() => ({
        title: document.title,
        text: document.body.innerText.slice(0, 350),
        players: Array.from(document.querySelectorAll('video')).map((v) => ({
          parent: v.parentElement.className,
          time: v.currentTime,
        })),
      })),
    );
    throw problem('NO_PLAYER', '没有检测到 B 站主播放器和标题。');
  }
  const title = (await heading.innerText()).trim();
  if (
    !title.includes(film.name) ||
    !title.includes('预告') ||
    !new URL(page.url()).pathname.replace(/\/$/, '').endsWith('/video/' + card.id)
  )
    throw problem('WRONG_TITLE', '当前播放器与选中的预告片不匹配。');
  await checkPage(page);
  report('verifying', { title, url });
  await video.evaluate((v) => {
    v.muted = true;
  });
  await sleep(750);
  if ((await readVideo(video)).paused) {
    const start = page
      .locator('.bpx-player-ctrl-play:visible,.bpx-player-video-perch:visible')
      .first();
    if (await start.isVisible()) await start.click({ timeout: 3000 }).catch(() => {});
    else await video.click({ timeout: 3000 }).catch(() => {});
  }
  const end = Date.now() + 12000,
    samples = [];
  while (Date.now() < end) {
    await checkPage(page);
    const s = await readVideo(video);
    if (s.error) throw problem('MEDIA_ERROR', '播放器错误 ' + s.error + '，未确认播放。');
    samples.push(s);
    if (samples.length > 3) samples.shift();
    if (confirmed(samples)) return { film: film.name, title, url, samples };
    await sleep(780);
  }
  report('unverified', { samples });
  throw problem('NOT_PLAYING', '标题已匹配，但未检测到连续播放。');
}
async function runVideo({ report = () => {} } = {}) {
  const started = Date.now();
  const browser = await loadDriver().launch({
    channel: 'chrome',
    headless: false,
    args: ['--mute-audio'],
  });
  try {
    const page = await browser.newPage({ viewport: null, locale: 'zh-CN' });
    page.setDefaultTimeout(5000);
    report('searching', { query: film.query });
    const card = await findTrailer(page, report);
    const result = await playTrailer(page, card, report);
    return { result: { ...result, elapsedMs: Date.now() - started }, close: () => browser.close() };
  } catch (err) {
    await browser.close().catch(() => {});
    throw err;
  }
}
module.exports = { runVideo, confirmed, selectTrailer, gateProblem };
if (require.main === module) {
  (async () => {
    if (process.argv.includes('--check-search')) {
      process.env.MOVIE_DIAGNOSTICS = '1';
      const browser = await loadDriver().launch({
        channel: 'chrome',
        headless: false,
        args: ['--mute-audio'],
      });
      try {
        const page = await browser.newPage({ viewport: null, locale: 'zh-CN' });
        await findTrailer(page, (step, data) => console.log(step, JSON.stringify(data)));
      } finally {
        await browser.close();
      }
      return;
    }
    const { result, close } = await runVideo({
      report: (step, data) => console.log(step, JSON.stringify(data)),
    });
    console.log('verified', JSON.stringify(result));
    await sleep(3500);
    await close();
  })().catch((e) => {
    console.error(e.code || e.name, e.message.slice(0, 720));
    process.exitCode = 1;
  });
}
