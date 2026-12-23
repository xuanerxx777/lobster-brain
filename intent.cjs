'use strict';
const reject = (message) => ({ kind: 'other', status: 'rejected', message });
function parse(text) {
  if (typeof text !== 'string' || !text.trim() || text.length > 160)
    return reject('请用一句话告诉我想做什么，最多 160 个字。');
  const input = text.normalize('NFKC').trim();
  const s = input.replace(/\s/g, '');
  if (
    /请勿|勿入|勿加|不要|不想|别|取消|无需|不用|停止|暂停|禁止|不需要|并非|先不|退出|不(?:播放|看|加入|进|去|参加)|算了/.test(
      s,
    )
  )
    return reject('收到，这次不操作 Mac。');
  if (/删除|关机|重启|下载|发给|安装|共享屏幕|命令行|开麦|开启摄像头|创建|发起|预定|预约/.test(s))
    return reject('目前只支持播放电影预告或加入腾讯会议，请一次说一件事。');
  const onlyCode = /^[0-9][0-9\s\-–—]*$/.test(input);
  if (onlyCode && /^\d{9,10}$/.test(input.replace(/\D/g, '')))
    return { kind: 'meeting', status: 'ready', code: input.replace(/\D/g, '') };
  const meet = /腾讯会议|会议号|会议码|参会|入会|加入会议|进会议|进会|开会|参加会议/.test(s);
  const video = /电影|预告|哪吒|视频|[Bb]站/.test(s);
  if (meet && video) return reject('我听到了两个任务。先选一个，完成后再发另一个吧。');
  if (meet) {
    if (/密码|口令|https?:|链接|验证码/.test(s))
      return reject('只需要会议号，请不要填写密码或邀请链接。');
    if (
      !/加入|参加|参会|进会|入会|进入|帮我进|开会/.test(s) &&
      !/^(?:腾讯会议|会议号|会议码)[:为是]?[–—\-\d]+$/.test(s)
    )
      return reject('要入会，请说「加入腾讯会议」并附上会议号。');
    const parts = input.match(/\d(?:[\d\s\-–—]*\d)?/g) || [];
    const code = (parts[0] || '').replace(/\D/g, '');
    if (parts.length !== 1 || !/^\d{9,10}$/.test(code))
      return {
        kind: 'meeting',
        status: 'needs_code',
        message: parts.length
          ? '请核对会议号，支持 9 或 10 位数字。'
          : '输入会议号，Mac 将直接发起入会。',
      };
    return { kind: 'meeting', status: 'ready', code };
  }
  if (video && /[看搜找播放]|来一|来个|打开|选一|推荐/.test(s)) {
    if (
      /爱奇艺|抖音|优酷|腾讯视频|小红书|youtube|正片|全集|完整版/i.test(s) ||
      (/《[^》]+》/.test(s) && !/《(?:哪吒|哪吒2|哪吒之魔童闹海)》/.test(s)) ||
      !/热门|热映|最近|最火|流行|随便|随机|推荐|哪吒|一部电影|个电影|电影预告|一部好看的电影/.test(s)
    )
      return reject('这一版只在 B 站播放精选电影预告。试试「放一部热门电影的预告片」。');
    return { kind: 'video', status: 'ready' };
  }
  return reject('这条指令还不会。试试下方的电影预告或腾讯会议。');
}
module.exports = { parse };
