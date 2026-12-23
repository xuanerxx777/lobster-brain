'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const http = require('node:http');
let link;
const original = require('./qr.cjs');
require.cache[require.resolve('./qr.cjs')].exports = (data) => {
  link = new URL(data);
  return original(data);
};
const { create } = require('./server.cjs');
test('仅本机可读配对码，手机凭一次性配对票访问，禁止跨站控制及重复执行', async () => {
  let resolveVideo;
  const calls = [];
  const { server, close } = create({
    launch: async (code) => {
      calls.push(code);
      return true;
    },
    video: () =>
      new Promise((r) => {
        resolveVideo = r;
      }),
  });
  try {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const mac = '127.0.0.1:' + port;
    const call = (host, url, data, token = '', origin = 'http://' + host) =>
      new Promise((resolve, reject) => {
        const req = http.request(
          {
            hostname: '127.0.0.1',
            port,
            path: url,
            method: data ? 'POST' : 'GET',
            headers: {
              Host: host,
              Origin: origin,
              'Content-Type': 'application/json',
              Authorization: 'Bearer ' + token,
            },
          },
          (res) => {
            let text = '';
            res.setEncoding('utf8');
            res.on('data', (s) => (text += s));
            res.on('end', () => resolve({ code: res.statusCode, text }));
          },
        );
        req.on('error', reject);
        req.end(data && JSON.stringify(data));
      });
    if (!JSON.parse((await call(mac, '/api/desk')).text).ip) return;
    assert.match((await call(mac, '/pair.svg')).text, /^<svg/);
    const lan = link.host;
    const ticket = link.hash.slice(1);
    assert.equal((await call(lan, '/api/desk')).code, 401);
    assert.equal((await call(lan, '/pair.svg')).code, 404);
    assert.equal((await call(lan, '/api/state')).code, 401);
    const pair = await call(lan, '/api/pair', { ticket });
    assert.equal(pair.code, 200);
    const key = JSON.parse(pair.text).token;
    assert.equal((await call(lan, '/api/pair', { ticket })).code, 401);
    assert.equal((await call(lan, '/api/state', null, key)).code, 200);
    assert.equal((await call(lan, '/api/desk', null, key)).code, 404);
    assert.equal(
      (await call(lan, '/api/run', { text: '看热门电影预告' }, key, 'http://www.example.com')).code,
      403,
    );
    assert.equal((await call(lan, '/api/run', { text: '加入腾讯会议 000-000-123' }, key)).code, 202);
    const body = (await call(mac, '/api/desk')).text;
    assert(!body.includes('000000123') && !body.includes('000-000-123'));
    const t = JSON.parse(body).task;
    assert.equal(t.status, 'awaiting');
    assert.deepEqual(calls, ['000000123']);
    assert.equal((await call(lan, '/api/run', { text: '000000123' }, key)).code, 409);
    assert.equal((await call(lan, '/api/meeting', { id: 'wrong', action: 'joined' }, key)).code, 409);
    const reply = await call(lan, '/api/meeting', { id: t.id, action: 'joined' }, key);
    assert.equal(JSON.parse(reply.text).task.status, 'reported');
    assert.equal(calls.length, 1);
    assert.equal((await call(lan, '/api/run', { text: '看热门电影预告' }, key)).code, 202);
    assert.equal((await call(lan, '/api/run', { text: '看热门电影预告' }, key)).code, 409);
    resolveVideo({ result: { title: '本地测试' }, close: async () => {} });
    assert.equal(JSON.parse((await call(lan, '/api/state', null, key)).text).task.status, 'success');
    await call(mac, '/pair.svg');
    await call(lan, '/api/pair', { ticket: link.hash.slice(1) });
    assert.equal((await call(lan, '/api/state', null, key)).code, 401);
  } finally {
    await close();
  }
});
