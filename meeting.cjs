'use strict';
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { setTimeout: wait } = require('node:timers/promises');
const run = promisify(execFile);

// 仅允许会议号。应用标识、路径和动作均固定，不执行用户提供的链接或脚本。
function meetingURL(code) {
  if (typeof code !== 'string' || !/^\d{9,10}$/.test(code)) throw new Error('INVALID_CODE');
  return 'wemeet://page/inmeeting?meeting_code=' + code;
}
async function joinMeeting(code, call = run) {
  const link = meetingURL(code);
  if (process.platform !== 'darwin' && call === run) throw new Error('MAC_ONLY');
  try {
    await call('/usr/bin/open', ['-b', 'com.tencent.meeting', link], { timeout: 9000 });
  } catch {
    throw Error('LAUNCH_FAILED');
  }
  for (let i = 0; i < 12; i++) {
    try {
      const { stdout } = await call('/usr/bin/pgrep', ['-x', 'TencentMeeting'], { timeout: 1500 });
      if (/^\d+$/m.test(stdout)) return true;
    } catch {}
    await wait(300);
  }
  throw new Error('START_UNCONFIRMED');
}
module.exports = { joinMeeting, meetingURL };
