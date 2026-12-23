'use strict';
const test = require('node:test'),
  assert = require('node:assert/strict');
const { joinMeeting, meetingURL } = require('./meeting.cjs');
const { parse } = require('./intent.cjs');
for (const input of [
  '000000123',
  '000-000-123',
  '０００ ０００ １２３',
  '加入腾讯会议 000–000–123',
  '会议号：000 000 123',
]) {
  test('直接按号触发：' + input, async () => {
    const parsed = parse(input);
    assert.equal(parsed.status, 'ready');
    assert.equal(parsed.kind, 'meeting');
    const actions = [];
    await joinMeeting(parsed.code, async (file, args) => {
      actions.push({ file, args });
      return { stdout: '123\n' };
    });
    assert.equal(actions.length, 2);
    assert.deepEqual(actions[0], {
      file: '/usr/bin/open',
      args: ['-b', 'com.tencent.meeting', 'wemeet://page/inmeeting?meeting_code=000000123'],
    });
    assert.equal(actions[1].file, '/usr/bin/pgrep');
  });
}
test('个人会议号和数字边界', () => {
  assert.equal(parse('000 000 1234').code, '0000001234');
  for (const s of ['', '000000123&foo', '12345678901', '1234', '000000123;', 'wemeet://page/test'])
    assert.throws(() => meetingURL(s));
  for (const s of [
    '请勿加入腾讯会议 000000123',
    '取消进入腾讯会议000000123',
    '000 000 123 和 000 000 456',
    '12345678901',
    '加入腾讯会议 12345678901',
  ])
    assert.notEqual(parse(s).status, 'ready');
});
test('启动失败时不重试、不回显原始参数', async () => {
  let calls = 0;
  await assert.rejects(
    joinMeeting('000000123', async () => {
      calls++;
      throw Error('000000123');
    }),
    { message: 'LAUNCH_FAILED' },
  );
  assert.equal(calls, 1);
});
