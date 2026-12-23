'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { confirmed, selectTrailer, gateProblem } = require('./video.cjs');
const samples = [0.552, 1.345, 2.138].map((time, i) => ({
  time,
  paused: false,
  ended: false,
  ready: 4,
  width: 640,
  height: 294,
  frames: 20 + 24 * i,
  error: null,
}));
test('播放时间和画面持续推进才判成功', () => {
  assert.equal(confirmed(samples), true);
  assert.equal(confirmed(samples.slice(0, 1)), false);
});
test('暂停、卡帧、黑屏占位和媒体错误不判为播放成功', () => {
  for (const change of [
    { paused: true },
    { time: 0.1 },
    { frames: 20 },
    { width: 0 },
    { ready: 1 },
    { error: 3 },
    { ended: true },
  ])
    assert.equal(confirmed([samples[0], { ...samples[1], ...change }, samples[2]]), false);
});
test('拒绝错误片名或未核实的自制预告，官方优先', () => {
  const wrong = { id: 'BV1zprUY2EGj', title: '哪吒3预告片', owner: '其他' };
  const fan = { id: 'BV1eyBgB2E1E', title: '哪吒之魔童闹海自制预告片', owner: '其他' };
  const selected = {
    id: 'BV1GWcTeeEDs',
    title: '《哪吒之魔童闹海》目前所有预告合集',
    owner: '圣兰再生',
  };
  const first = {
    id: 'BV1zprUY2EGj',
    title: '电影《哪吒之魔童闹海》首支预告',
    owner: '电影哪吒之魔童闹海',
  };
  assert.equal(selectTrailer([wrong, fan]), undefined);
  assert.equal(selectTrailer([wrong, fan, selected]), selected);
  assert.equal(selectTrailer([selected, first]), first);
});
test('验证与登录限制会终止，普通登录入口不会误判', () => {
  assert.equal(gateProblem(200, '登录\n搜索'), undefined);
  assert.equal(gateProblem(412, '').code, 'SITE_CHECK');
  assert.equal(gateProblem(200, '请完成验证').code, 'SITE_CHECK');
  assert.equal(gateProblem(200, '登录后才能观看').code, 'LOGIN_REQUIRED');
});
