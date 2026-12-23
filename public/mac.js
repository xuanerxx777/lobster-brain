'use strict';
const el = (id) => document.getElementById(id);
const names = { video: '电影预告', meeting: '腾讯会议', other: '其他指令' };
const labels = {
  running: '执行中',
  success: '已完成',
  pending: '旧版未执行',
  awaiting: '已发起',
  reported: '本人确认',
  unconfirmed: '未确认',
  cancelled: '已取消',
  failed: '失败',
  timeout: '超时',
  rejected: '未执行',
  needs_code: '待补充',
};
const reasons = {
  UNSUPPORTED: '未匹配或指令不明确',
  MEETING_PENDING: '旧版仅识别，未执行',
  MEETING_OPEN: '无法核实客户端启动',
  NO_CONFIRM: '未反馈结果',
  CANCELLED: '已发起，未反馈结果',
  USER_JOINED: '用户确认已入会',
  USER_FAILED: '用户反馈未入会',
  MISSING_CODE: '待补充有效会议号',
  NO_PLAYER: '未找到播放器',
  WRONG_TITLE: '影片不匹配',
  MEDIA_ERROR: '媒体错误',
  NOT_PLAYING: '播放未推进',
  NOT_FOUND: '未找到相关预告',
  SITE_CHECK: '站点验证',
  LOGIN_REQUIRED: '需要登录',
  UNAVAILABLE: '视频不可用',
  REDIRECT: '页面异常跳转',
  PAGE_ERROR: '页面错误',
  TIMEOUT: '响应超时',
  BROWSER: '播放器被关闭或不可用',
};
let reveal = true,
  prev = false,
  busy = false,
  sig = '';
function showQR(yes) {
  reveal = yes;
  el('qr').src = yes ? '/pair.svg?refresh=' + Date.now() : '/mascot.svg';
  el('qr').alt = yes ? '手机配对二维码' : '小虾已隐藏二维码';
  el('mask').textContent = yes ? '隐藏配对码' : '显示新配对码';
  el('qrText').textContent = yes ? '一次有效 · 请勿公开' : '二维码已隐藏，可安全录屏';
}
el('mask').onclick = () => showQR(!reveal);
function format(ms) {
  return (ms / 1000).toFixed(1) + ' 秒';
}
async function tick() {
  if (busy) return;
  busy = true;
  try {
    const res = await fetch('/api/desk', { cache: 'no-store', signal: AbortSignal.timeout(4500) });
    if (!res.ok) throw Error();
    const { online, history, task, ip, now, expires } = await res.json();
    if (online && !prev) showQR(false);
    if (reveal && expires && expires < now) showQR(true);
    prev = online;
    el('connected').className = 'connect ' + (online ? 'good' : '');
    el('connected').textContent = online ? '手机已连接' : '等待手机连接';
    el('pairHint').textContent = online
      ? '手机已配对，可以发送指令。'
      : ip
        ? '手机与 Mac 连上同一 Wi-Fi，用手机相机扫码。'
        : '未找到局域网地址，请连接 Wi-Fi 后重新启动。';
    if (!ip) {
      showQR(false);
      el('mask').hidden = true;
      el('qrText').hidden = true;
    }
    el('currently').textContent = task
      ? names[task.kind] + '  /  ' + labels[task.status]
      : '当前任务';
    el('now').textContent = task?.message || '准备好了，等你发指令';
    el('extra').textContent = task?.title || (task ? '' : '用手机发一句话，我来操作这台 Mac。');
    const cur = JSON.stringify([history[0]?.id, task?.status]);
    if (cur === sig) return;
    sig = cur;
    const finished = history.filter(
      (i) => i.kind === 'video' && ['success', 'timeout', 'failed'].includes(i.status),
    );
    const success = finished.filter((i) => i.status === 'success');
    const current = ['running', 'awaiting'].includes(task?.status);
    el('total').textContent = history.length + Number(current);
    const ok = history.filter((i) => i.status === 'reported').length,
      bad = history.filter((i) => i.reason === 'USER_FAILED').length;
    el('feedback').textContent = '会议回执：已入会 ' + ok + ' 次，未入会 ' + bad + ' 次。';
    el('attempts').textContent = '已结束 ' + finished.length + ' 次播放任务';
    el('rate').textContent = finished.length
      ? Math.round((success.length / finished.length) * 100) + '%'
      : '—';
    el('won').textContent = finished.length ? '已核验成功 ' + success.length + ' 次' : '暂无执行数据';
    el('mean').textContent = success.length
      ? format(success.reduce((a, t) => a + t.ms, 0) / success.length)
      : '—';
    const list = current ? [task, ...history] : history;
    el('empty').hidden = list.length > 0;
    el('rows').replaceChildren(
      ...list.slice(0, 10).map((t) => {
        const tr = document.createElement('tr');
        const message =
          reasons[t.reason] ||
          (t.status === 'success'
            ? t.kind === 'video'
              ? '已核验播放进度'
              : '已核实入会'
            : t.status === 'awaiting'
              ? '已向客户端发送会议号'
              : '正在执行');
        [
          new Date(t.started).toLocaleTimeString('zh-CN', { hour12: false }),
          names[t.kind],
          labels[t.status],
          finished.includes(t) || ['reported', 'failed'].includes(t.status) ? format(t.ms) : '—',
          message,
        ].forEach((v, i) => {
          const td = document.createElement('td');
          td.textContent = v;
          if (i === 2) td.dataset.state = t.status;
          tr.append(td);
        });
        return tr;
      }),
    );
    const counts = {};
    for (const t of history.filter((t) => ['failed', 'timeout'].includes(t.status))) {
      const tag = reasons[t.reason] || '未确认';
      counts[tag] = (counts[tag] || 0) + 1;
    }
    el('failures').textContent =
      (Object.keys(counts).length
        ? '失败原因  ' +
          Object.entries(counts)
            .map(([k, v]) => k + ' × ' + v)
            .join('，') +
          '。'
        : '') + ' 播放成功率只统计已结束的播放任务。会议结果由本人反馈，不计入自动核验。';
  } catch {
    el('connected').className = 'connect bad';
    el('connected').textContent = '本地服务已断开';
  } finally {
    busy = false;
  }
}
tick();
setInterval(tick, 1300);
