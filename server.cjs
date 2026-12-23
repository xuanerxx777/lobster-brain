'use strict';
const http = require('node:http'),
  os = require('node:os'),
  fs = require('node:fs'),
  path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { parse } = require('./intent.cjs');
const { runVideo } = require('./video.cjs');
const { joinMeeting } = require('./meeting.cjs');
const qr = require('./qr.cjs');
const base = path.join(__dirname, 'public');
const hosts = Object.entries(os.networkInterfaces())
  .flatMap(([key, arr]) =>
    arr
      .filter(
        (n) =>
          n.family === 'IPv4' &&
          !n.internal &&
          /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(n.address),
      )
      .map((n) => ({ key, ip: n.address })),
  )
  .sort((a, b) => a.key.localeCompare(b.key));
function create({
  video = runVideo,
  launch = joinMeeting,
  logFile,
  localOnly = false,
  ttl = 300000,
} = {}) {
  const ip = localOnly ? '127.0.0.1' : (hosts.find((a) => a.key === 'en0') || hosts[0])?.ip;
  const keys = new Set();
  let ticket,
    expires = 0,
    lastPhone = 0,
    playing = null,
    task = null;
  let history = [],
    expiryTimer;
  function release() {
    clearTimeout(expiryTimer);
  }
  if (logFile && fs.existsSync(logFile)) {
    history = fs
      .readFileSync(logFile, 'utf8')
      .trim()
      .split('\n')
      .map((v) => {
        try {
          return JSON.parse(v);
        } catch {
          return null;
        }
      })
      .filter(Boolean)
      .slice(-200);
  }
  const running = () => task?.status === 'running';
  function makePair() {
    if (!ticket || Date.now() > expires) {
      ticket = randomBytes(18).toString('base64url');
      expires = Date.now() + 10 * 60 * 1000;
    }
    return qr('http://' + ip + ':' + server.address().port + '/#' + ticket);
  }
  function record(t) {
    const safe = {
      id: t.id,
      kind: t.kind,
      status: t.status,
      started: t.started,
      ms: t.ms,
      reason: t.reason || '',
      stage: t.step,
    };
    history.push(safe);
    if (history.length > 200) history.shift();
    if (logFile) {
      try {
        fs.mkdirSync(path.dirname(logFile), { recursive: true, mode: 0o700 });
        fs.appendFileSync(logFile, JSON.stringify(safe) + '\n', { mode: 0o600 });
      } catch {
        console.error('日志未能写入，当前记录仅在内存中可用。');
      }
    }
  }
  function finish(t, status, message, reason = '') {
    if (task !== t) return;
    if (t.kind === 'meeting') release();
    Object.assign(t, { status, message, reason, ms: Date.now() - t.started });
    record(t);
  }
  async function prepare(t, code) {
    t.step = 1;
    t.message = '正在向 Mac 发送入会请求';
    try {
      const ok = await launch(code);
      if (task !== t) return;
      if (!ok) throw Error('START_UNCONFIRMED');
      Object.assign(t, {
        step: 2,
        status: 'awaiting',
        message: 'Mac 已按号发起入会',
        ms: Date.now() - t.started,
      });
      expiryTimer = setTimeout(() => {
        if (t === task && t.status === 'awaiting')
          finish(t, 'unconfirmed', '已发起入会，未收到结果反馈。', 'NO_CONFIRM');
      }, ttl);
      expiryTimer.unref();
    } catch {
      finish(
        t,
        'failed',
        '无法确认腾讯会议已接收入会请求。请检查 Mac 上的客户端后重试。',
        'MEETING_OPEN',
      );
    }
  }
  async function execute(t) {
    try {
      if (playing) {
        await playing.close().catch(() => {});
        playing = null;
      }
      const { close, result } = await video({
        report: (step, info) => {
          if (task !== t) return;
          if (step === 'searching')
            Object.assign(t, { step: 1, message: '正在 B 站搜索《哪吒之魔童闹海》' });
          if (step === 'found')
            Object.assign(t, { step: 2, message: '已找到预告，正在打开播放器', title: info.title });
          if (step === 'verifying')
            Object.assign(t, { step: 3, message: '正在检查画面和播放进度', title: info.title });
        },
      });
      playing = { close };
      Object.assign(t, { step: 4, title: result.title, film: result.film });
      finish(t, 'success', '已在 Mac 上播放');
    } catch (e) {
      const known = [
        'NO_PLAYER',
        'WRONG_TITLE',
        'MEDIA_ERROR',
        'NOT_PLAYING',
        'NOT_FOUND',
        'SITE_CHECK',
        'LOGIN_REQUIRED',
        'UNAVAILABLE',
        'REDIRECT',
        'PAGE_ERROR',
      ];
      const timed = e.name === 'TimeoutError';
      const reason = timed ? 'TIMEOUT' : known.includes(e.code) ? e.code : 'BROWSER';
      finish(
        t,
        timed ? 'timeout' : 'failed',
        timed
          ? 'B 站响应超时，请检查 Mac 网络再试。'
          : reason === 'BROWSER'
            ? 'Chrome 未能启动或窗口已关闭，请检查后重试。'
            : e.message,
        reason,
      );
    }
  }
  function begin(text) {
    const r = parse(text);
    const t = (task = {
      id: randomUUID(),
      kind: r.kind,
      status: 'running',
      started: Date.now(),
      step: 0,
      message: '正在启动 Chrome',
    });
    if (r.status !== 'ready')
      finish(t, r.status, r.message, r.status === 'needs_code' ? 'MISSING_CODE' : 'UNSUPPORTED');
    else if (r.kind === 'meeting') {
      t.title = '腾讯会议 · 尾号 ' + r.code.slice(-3);
      void prepare(t, r.code);
    } else void execute(t);
    return t;
  }
  const server = http.createServer(async (req, res) => {
    const host = req.headers.host,
      port = server.address().port,
      route = req.url?.split('?')[0];
    const local =
      ['localhost:' + port, '127.0.0.1:' + port].includes(host) &&
      req.socket.remoteAddress === '127.0.0.1';
    const allowed = local || (!!ip && host === ip + ':' + port);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    );
    function send(code, data, mime = 'application/json') {
      res.writeHead(code, { 'Content-Type': mime + '; charset=utf-8' });
      res.end(mime === 'application/json' ? JSON.stringify(data) : data);
    }
    try {
      if (!allowed || (req.headers.origin && req.headers.origin !== 'http://' + host))
        return send(403, {});
      if (req.method === 'GET') {
        const pages = {
          '/': 'index.html',
          '/style.css': 'style.css',
          '/control.js': 'control.js',
          '/mascot.svg': 'mascot.svg',
          '/logo.svg': 'logo.svg',
        };
        if (local) Object.assign(pages, { '/mac': 'mac.html', '/mac.js': 'mac.js' });
        if (Object.hasOwn(pages, route)) {
          const file = pages[route];
          const ext = path.extname(file);
          return send(
            200,
            fs.readFileSync(path.join(base, file)),
            {
              '.html': 'text/html',
              '.svg': 'image/svg+xml',
              '.css': 'text/css',
              '.js': 'text/javascript',
            }[ext],
          );
        }
        if (local && route === '/pair.svg' && ip) return send(200, makePair(), 'image/svg+xml');
        if (local && route === '/api/desk')
          return send(200, {
            ip: ip || '',
            online: Date.now() - lastPhone < 6500,
            now: Date.now(),
            task,
            history: history.slice().reverse(),
            expires,
          });
      }
      if (!route.startsWith('/api/')) return send(404, {});
      if (req.method === 'POST' && req.headers['content-type'] !== 'application/json')
        return send(415, {});
      const read = async () => {
        let body = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          body += chunk;
          if (body.length > 1500) throw Error();
        }
        return JSON.parse(body);
      };
      if (req.method === 'POST' && route === '/api/pair') {
        const body = await read();
        if (!ticket || body.ticket !== ticket || Date.now() > expires) return send(401, {});
        ticket = null;
        expires = 0;
        const token = randomBytes(24).toString('base64url');
        keys.clear();
        keys.add(token);
        return send(200, { token });
      }
      const auth = req.headers.authorization || '';
      if (!local && !(auth.startsWith('Bearer ') && keys.has(auth.slice(7)))) return send(401, {});
      if (req.method === 'GET' && route === '/api/state') {
        if (!local) lastPhone = Date.now();
        return send(200, { task, now: Date.now() });
      }
      if (req.method === 'POST' && route === '/api/run') {
        const input = await read();
        if (running() || task?.status === 'awaiting') return send(409, { task });
        return send(202, { task: begin(input.text), now: Date.now() });
      }
      if (req.method === 'POST' && route === '/api/meeting') {
        const { id, action } = await read();
        const t = task;
        if (!t || t.kind !== 'meeting' || t.status !== 'awaiting' || t.id !== id)
          return send(409, { task });
        if (action === 'joined') {
          t.step = 3;
          finish(t, 'reported', '你已确认在 Mac 上加入会议', 'USER_JOINED');
        } else if (action === 'failed') {
          finish(t, 'failed', '你反馈未能入会。请核对会议号、登录状态和主持人设置。', 'USER_FAILED');
        } else if (action === 'cancel') {
          finish(t, 'cancelled', '已停止等待，不会退出 Mac 上的会议。', 'CANCELLED');
        } else return send(400, {});
        return send(200, { task });
      }
      if (req.method === 'POST' && route === '/api/dismiss') {
        const body = await read();
        if (!running() && task?.status !== 'awaiting' && task?.id === body.id) task = null;
        return send(200, { task });
      }
      return send(404, {});
    } catch (e) {
      if (!res.headersSent) send(400, { message: '请求无效，请重试。' });
    }
  });
  const close = async () => {
    release();
    server.close();
    server.closeIdleConnections();
    if (playing) await playing.close().catch(() => {});
  };
  return { server, ip, close };
}
module.exports = { create };
if (require.main === module) {
  const { server, ip, close } = create({
    localOnly: process.argv.includes('--local'),
    logFile: path.join(
      os.homedir(),
      'Library',
      'Application Support',
      'LobsterBrain',
      'events.jsonl',
    ),
  });
  const port = Number(process.env.PORT || 4178);
  server.on('error', (e) => {
    console.error(e.code === 'EADDRINUSE' ? '端口已被占用，请检查是否已经启动。' : e.message);
    process.exitCode = 1;
  });
  server.listen(port, ip && ip !== '127.0.0.1' ? '0.0.0.0' : '127.0.0.1', () => {
    console.log('龙虾脑已启动  http://127.0.0.1:' + port + '/mac');
    console.log(
      ip
        ? '请在 Mac 页面扫码配对。仅在可信局域网中使用，按 Ctrl+C 可关闭。'
        : '未找到局域网地址。请连接 Wi-Fi 再重启。',
    );
  });
  for (const signal of ['SIGINT', 'SIGTERM'])
    process.once(signal, async () => {
      await close();
      process.exit(0);
    });
}
