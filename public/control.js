'use strict';
const $ = (s) => document.querySelector(s);
let token = localStorage.getItem('lobster-pair') || '',
  online = false,
  task = null,
  busy = false,
  stale = 0,
  last = '',
  delta = 0;
const stages = ['识别播放指令', '在 B 站搜索预告', '打开匹配的视频', '核对播放进度'];
const statusMap = {
  running: '执行中',
  success: '已完成',
  failed: '执行失败',
  timeout: '超时',
  pending: '旧版记录',
  awaiting: '已发起',
  reported: '本人确认',
  cancelled: '已取消',
  unconfirmed: '未确认',
  needs_code: '待补充',
  rejected: '未执行',
};
const hide = (id, val) => {
  $(id).hidden = !!val;
};
async function request(route, data) {
  const res = await fetch('/api/' + route, {
    method: data ? 'POST' : 'GET',
    cache: 'no-store',
    headers: {
      Authorization: 'Bearer ' + token,
      ...(data ? { 'Content-Type': 'application/json' } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(5500),
  });
  if (!res.ok && res.status !== 409) throw Error(res.status);
  return await res.json();
}
function connection(up, why) {
  online = up;
  const el = $('#connect');
  el.className = 'connect ' + (up ? 'good' : 'bad');
  el.textContent = up ? 'Mac 已连接' : why === '401' ? '等待配对' : '连接中断';
  hide('#network', up);
  $('#network').textContent = up
    ? ''
    : why === '401'
      ? '请在 Mac 上打开配对页，用手机相机扫描最新二维码。'
      : '没有连上 Mac，请检查是否在同一 Wi-Fi 下，并确认龙虾脑还在运行。正在重连…';
  enable();
}
function enable() {
  const locked = busy || !online || task?.status === 'running';
  for (const id of [
    '#send',
    '#submitCode',
    '#retry',
    '#dismiss',
    '#joined',
    '#notJoined',
    '#cancelMeeting',
  ])
    $(id).disabled = locked;
  $('#prompt').disabled = busy;
}
function clock() {
  if (!task) return;
  const elapsed = task.ms ?? Date.now() + delta - task.started;
  $('#elapsed').textContent =
    task.kind === 'video' || task.status === 'reported'
      ? (Math.max(0, elapsed) / 1000).toFixed(1) + ' 秒'
      : '';
}
function render(data) {
  if (data.now) delta = data.now - Date.now();
  task = data.task;
  const signature = JSON.stringify(task);
  if (signature === last) return;
  last = signature;
  const running = task?.status === 'running';
  const active = task && !['rejected'].includes(task.status);
  $('.shell').classList.toggle('active', !!active);
  hide('#result', !task);
  hide('#examples', active);
  hide('#composer', active);
  enable();
  if (!task) return;
  const { status, message, title, step } = task;
  $('#result').dataset.state = status;
  $('#label').textContent = statusMap[status];
  $('#report').textContent = message;
  $('#detail').textContent = title || '';
  $('#steps').replaceChildren();
  hide('#steps', task.kind !== 'video');
  if (task.kind === 'video') {
    stages.forEach((name, i) => {
      const li = document.createElement('li');
      li.className = i < step ? 'done' : i === step && running ? 'now' : '';
      li.textContent = name;
      $('#steps').append(li);
    });
  }
  hide('#supplement', status !== 'needs_code');
  hide('.resolution', running || status === 'awaiting');
  hide('#confirmMeeting', status !== 'awaiting');
  if (task.kind === 'meeting' && status === 'reported')
    $('#detail').textContent = title + ' · 由你确认，未读取屏幕';
  $('#retry').textContent = task.kind === 'meeting' ? '重新填号' : '重新执行';
  hide('#retry', !['failed', 'timeout'].includes(status));
  clock();
}
async function poll() {
  if (busy || stale) return;
  const seq = ++stale;
  try {
    const state = await request('state');
    if (!busy && stale === seq) {
      connection(true);
      render(state);
    }
  } catch (err) {
    if (!busy) connection(false, err.message);
  } finally {
    stale = 0;
  }
}
async function send(text, discard = false) {
  if (busy || !online || task?.status === 'running') return;
  if (!discard && !text.trim()) {
    $('#prompt').focus();
    $('#prompt').placeholder = '先写一句话，或点下方示例';
    return;
  }
  busy = true;
  enable();
  stale++;
  try {
    const state = await request(discard ? 'dismiss' : 'run', discard ? { id: task?.id } : { text });
    $('#prompt').value = '';
    $('#meetingId').value = '';
    document.activeElement.blur();
    render(state);
    window.scrollTo(0, 0);
  } catch (err) {
    connection(false, err.message);
  } finally {
    busy = false;
    stale = 0;
    enable();
  }
}
const suggestion = (t) => {
  if (task && task.status !== 'rejected') return;
  $('#prompt').value = t;
  $('#prompt').focus();
};
$('#movie').onclick = () => suggestion('帮我找一部热门电影，播放相关视频');
$('#meeting').onclick = () => {
  if (online && !busy) send('加入腾讯会议');
};
$('#composer').onsubmit = (e) => {
  e.preventDefault();
  send($('#prompt').value);
};
$('#prompt').onkeydown = (e) => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    send(e.target.value);
  }
};
$('#supplement').onsubmit = (e) => {
  e.preventDefault();
  send('加入腾讯会议，会议号 ' + $('#meetingId').value);
};
$('#dismiss').onclick = () => send('', true);
$('#retry').onclick = () => send(task?.kind === 'meeting' ? '加入腾讯会议' : '帮我放热门电影预告');
async function respond(action) {
  if (!online || busy || task?.status !== 'awaiting') return;
  busy = true;
  stale++;
  enable();
  try {
    const r = await request('meeting', { id: task.id, action });
    render(r);
    if (action === 'cancel' && r.task?.status === 'cancelled')
      render(await request('dismiss', { id: r.task.id }));
  } catch (e) {
    connection(false, e.message);
  } finally {
    busy = false;
    stale = 0;
    enable();
  }
}
$('#joined').onclick = () => respond('joined');
$('#notJoined').onclick = () => respond('failed');
$('#cancelMeeting').onclick = () => respond('cancel');
(async () => {
  const ticket = location.hash.slice(1);
  if (ticket) {
    history.replaceState(null, '', '/');
    try {
      const data = await request('pair', { ticket });
      token = data.token;
      localStorage.setItem('lobster-pair', token);
    } catch (e) {
      connection(false, e.message);
    }
  }
  await poll();
  setInterval(() => {
    if (document.visibilityState === 'visible') poll();
  }, 1050);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) poll();
  });
  setInterval(clock, 200);
})();
