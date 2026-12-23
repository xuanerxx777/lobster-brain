const test = require('node:test'),
  assert = require('node:assert/strict');
const { parse } = require('./intent.cjs');
for (const [name, text, kind, status] of [
  ['视频口语', '帮我找一部热门电影，播放相关视频', 'video', 'ready'],
  ['视频简写', '在B站放个电影预告', 'video', 'ready'],
  ['入会连字符', '帮我加入腾讯会议，会议号 000-000-123', 'meeting', 'ready'],
  ['入会全角', '进入腾讯会议 ０００ ０００ １２３', 'meeting', 'ready'],
  ['会议缺号', '加入腾讯会议', 'meeting', 'needs_code'],
  ['会议号过短', '加入腾讯会议，会议码1234', 'meeting', 'needs_code'],
  ['多意图', '帮我入会，再放一个电影预告', 'other', 'rejected'],
  ['否定', '不要播放热门电影预告', 'other', 'rejected'],
  ['无关', '今天天气怎么样', 'other', 'rejected'],
  ['命令注入', '加入腾讯会议并关机', 'other', 'rejected'],
  ['不创建', '创建一个腾讯会议', 'other', 'rejected'],
  ['不传密码', '加入腾讯会议，密码是123', 'other', 'rejected'],
  ['其他平台', '打开抖音播放热门电影预告', 'other', 'rejected'],
  ['指定其他电影', '帮我播放《其他电影》的电影预告', 'other', 'rejected'],
])
  test(name, () => {
    const r = parse(text);
    assert.equal(r.kind, kind);
    assert.equal(r.status, status);
    if (r.kind === 'meeting' && r.status === 'ready') assert.equal(r.code, '000000123');
  });
