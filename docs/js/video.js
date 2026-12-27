// หน้าวิดีโอของนักเรียน: เล่นยูทูบ เก็บการดูไว้ในเครื่องก่อน แล้วส่งเป็นชุด

const TICK_MS = 500;
const sendDelay = () => 40000 + Math.random() * 20000; // สุ่มเวลา ทั้งห้องจะได้ไม่ส่งพร้อมกัน

const youtubeReady = new Promise((resolve) => { window.onYouTubeIframeAPIReady = resolve; });

function loadYoutube() {
  return new Promise((resolve, reject) => {
    youtubeReady.then(resolve);
    if (window.YT) return;
    const script = document.querySelector('script[src*="iframe_api"]') || el('script', { src: 'https://www.youtube.com/iframe_api' });
    script.addEventListener('error', () => {
      script.remove(); // ให้ลองโหลดใหม่ได้
      reject(new Error('เปิดวิดีโอไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'));
    });
    if (!script.isConnected) document.head.append(script);
  });
}

const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

function youtubeError(code) {
  return [101, 150].includes(code) ? 'เจ้าของคลิปไม่อนุญาตให้เล่นนอกยูทูบ' : `เปิดคลิปไม่ได้ (รหัส ${code})`;
}

// onEnd ถูกเรียกเมื่อดูจบในเครื่องนี้ onDone เมื่อหลังบ้านยืนยันแล้วว่าดูจบ
function videoPlayer(video, onDone, onEnd) {
  const recorder = createRecorder(video);
  const { state } = recorder;
  const watch = createWatch(state, recorder.addEvent);
  const loop = createLoopCheck(video.durationSec);
  let player = null;
  let playing = false;

  const target = el('div');
  const playButton = el('button', { className: 'btn btn-pink', type: 'button', disabled: true, onclick: () => (playing ? player.pauseVideo() : player.playVideo()) }, 'เล่น');
  const backButton = el('button', { className: 'btn', type: 'button', disabled: true, onclick: () => moveTo(Math.max(0, state.lastSec - 10)) }, 'ถอยหลัง 10 วินาที');
  const fullButton = el('button', { className: 'btn', type: 'button', onclick: toggleFull }, 'เต็มจอ');
  const slider = el('input', { type: 'range', min: 0, max: video.durationSec, step: 1, disabled: true, onchange: () => moveTo(Number(slider.value)) });
  slider.setAttribute('aria-label', 'ตำแหน่งในวิดีโอ');
  const time = el('span', { className: 'time' });
  const status = el('p', { role: 'status' });
  const warning = el('p', { className: 'message', role: 'alert' });
  const saved = el('p', { className: 'message', role: 'status' });
  const unsaved = () => state.done && !video.progress.done && user?.role === 'student'; // ดูจบแล้วแต่หลังบ้านยังไม่ยืนยัน
  const box = el('section', { className: 'panel video' }, el('div', { className: 'screen' }, target),
    el('div', { className: 'controls' }, slider, playButton, backButton, fullButton, time), warning);
  recorder.onsaved = (err, done) => {
    if (done && !video.progress.done) {
      video.progress.done = true;
      onDone();
    }
    if (unsaved()) {
      say(saved, 'bad', 'ดูจบแล้ว รอบันทึก ไม่ต้องดูใหม่');
      saved.append(' ', el('button', { className: 'btn', type: 'button', onclick: sendEnd }, 'ลองใหม่'));
    } else if (err) say(saved, 'bad', 'ยังบันทึกไม่ได้ จะลองใหม่ให้เอง ดูต่อได้เลย');
    else say(saved, 'ok', 'บันทึกการดูแล้ว');
    show();
  };

  function sendEnd() {
    say(saved, 'wait', 'ดูจบแล้ว กำลังบันทึก ไม่ต้องดูใหม่');
    onEnd();
    recorder.send();
  }

  function show() {
    if (document.activeElement !== slider) slider.value = state.lastSec;
    time.textContent = `${clock(state.lastSec)} / ${clock(video.durationSec)}`;
    playButton.textContent = playing ? 'หยุด' : 'เล่น';
    status.parentNode.hidden = unsaved();
    status.textContent = state.done ? '✓ ดูจบแล้ว ดูซ้ำและเลื่อนไปตรงไหนก็ได้'
      : 'รอบแรกต้องดูจนจบ เลื่อนไปข้างหน้าไม่ได้ แต่ถอยหลังได้';
  }

  function seekTo(sec) {
    loop.seek(sec, performance.now());
    player.seekTo(sec, true);
  }

  function pullBack(sec) {
    seekTo(sec);
    warning.textContent = 'ยังข้ามไปข้างหน้าไม่ได้ ดูต่อจากตรงนี้นะ';
    setTimeout(() => { warning.textContent = ''; }, 4000);
  }

  function moveTo(sec) {
    const allowed = watch.seek(sec, performance.now());
    if (allowed === sec) seekTo(sec);
    else pullBack(allowed);
    slider.blur();
    show();
  }

  function tick() {
    if (!playing) return;
    const now = player.getCurrentTime();
    if (loop.tick(now, performance.now())) return finish();
    const back = watch.tick(now, performance.now());
    if (back !== null) pullBack(back);
    recorder.keep();
    show();
  }

  function onStateChange({ data }) {
    const { PLAYING, PAUSED, ENDED } = YT.PlayerState;
    if (data === PLAYING && !playing) {
      playing = true;
      watch.play(player.getCurrentTime(), performance.now());
      recorder.start();
      recorder.keep();
    } else if (data === PAUSED && playing) {
      tick();
      playing = false;
      watch.stop('pause', state.lastSec);
      recorder.keep();
    } else if (data === ENDED) finish();
    show();
  }

  function finish() {
    playing = false;
    const back = watch.end(video.durationSec, performance.now());
    if (back === null) {
      loop.seek(0, performance.now());
      player.cueVideoById(video.youtubeId); // กลับไปต้นคลิป ไม่ให้ยูทูบแสดงคลิปอื่น
      recorder.keep();
      if (document.fullscreenElement || document.webkitFullscreenElement || box.classList.contains('full')) toggleFull(); // ออกจากเต็มจอให้เห็นว่าทำอะไรต่อ
      if (unsaved()) sendEnd();
      else recorder.send();
    } else {
      pullBack(back);
      player.playVideo();
    }
    show();
  }

  function toggleFull() {
    if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    else if (box.classList.contains('full')) setFull(false);
    else if (box.requestFullscreen && !/iPhone/.test(navigator.userAgent)) {
      // หมุนเป็นแนวนอนให้เลย แม้เครื่องล็อกการหมุนไว้ เครื่องที่สั่งหมุนไม่ได้ก็ยังเต็มจอ
      box.requestFullscreen().then(() => screen.orientation?.lock?.('landscape').catch(() => {}), () => setFull(true));
    } else setFull(true); // ไอโฟนสั่งหมุนไม่ได้ จึงขยายกล่องแทน แล้วหมุนกล่องด้วย CSS
  }

  function setFull(on) {
    box.classList.toggle('full', on);
    showFullButton();
  }

  function showFullButton() {
    fullButton.textContent = document.fullscreenElement || box.classList.contains('full') ? 'ย่อจอ' : 'เต็มจอ';
  }

  // สลับแท็บหรือปิดหน้า: หยุดเล่นและส่งที่ค้างทันที
  function onHide() {
    if (document.visibilityState !== 'hidden') return;
    leave();
  }

  function leave() {
    if (playing) {
      tick();
      playing = false;
      player.pauseVideo();
      watch.stop('leave', state.lastSec);
      recorder.keep();
      show();
    }
    recorder.sendLast();
  }

  const timer = setInterval(tick, TICK_MS);
  document.addEventListener('visibilitychange', onHide);
  document.addEventListener('fullscreenchange', showFullButton);
  window.addEventListener('pagehide', leave);
  leavePage = () => {
    leave();
    clearInterval(timer);
    recorder.stop();
    document.removeEventListener('visibilitychange', onHide);
    document.removeEventListener('fullscreenchange', showFullButton);
    window.removeEventListener('pagehide', leave);
    player?.destroy?.();
  };

  const open = () => loadYoutube().then(() => {
    if (!target.isConnected) return;
    player = new YT.Player(target, {
      host: 'https://www.youtube-nocookie.com',
      videoId: video.youtubeId,
      playerVars: { controls: 0, disablekb: 1, fs: 0, playsinline: 1, rel: 0, iv_load_policy: 3, start: Math.floor(state.lastSec) },
      events: {
        onReady: () => { for (const control of [playButton, backButton, slider]) control.disabled = false; },
        onStateChange,
        onError: ({ data }) => { warning.textContent = youtubeError(data) + ' บอกคุณครู'; },
      },
    });
  }, (err) => warning.replaceChildren(err.message + ' ', el('button', { className: 'btn', type: 'button', onclick: () => { warning.textContent = ''; open(); } }, 'ลองใหม่')));
  open();
  const view = el('div', { className: 'stack' }, box, saved, el('div', { className: 'rule' }, status));
  show();
  if (unsaved()) sendEnd(); // เปิดหน้าใหม่ก่อนที่ครั้งก่อนจะบันทึกได้
  return view;
}

// เก็บยอดสะสมและเหตุการณ์ไว้ในเครื่อง ส่งไม่สำเร็จก็ยังอยู่ และส่งใหม่ได้โดยไม่นับซ้ำ
function createRecorder(video) {
  if (user.role === 'teacher') {
    const skip = () => {}; // ครูดูตัวอย่าง ไม่บันทึกอะไร
    return { state: { ...video.progress, done: true }, addEvent: skip, keep: skip, start: skip, stop: skip, send: skip, sendLast: skip };
  }
  const key = `watch_${ENV}_${user.studentId}_${video.videoId}`;
  const local = JSON.parse(localStorage.getItem(key) || 'null');
  const state = { ...video.progress };
  if (local) {
    for (const name of ['maxSec', 'views', 'watchedSec', 'skipAttempts']) state[name] = Math.max(state[name], local.state[name]);
    state.done = state.done || local.state.done;
    state.lastSec = local.state.lastSec;
  }
  let queue = local?.queue || [];
  let batch = local?.batch || null; // ชุดที่เคยส่งแล้วแต่ยังไม่รู้ผล
  let dirty = !!local;
  let sending = false;
  let timer = null;

  const recorder = { state, onsaved: () => {}, addEvent, keep, start, stop, send, sendLast };

  function addEvent(type, from, to) {
    queue.push({ type, from, to, round: state.views, at: Date.now() });
  }

  function keep() {
    dirty = true;
    store();
  }

  function store() {
    localStorage.setItem(key, JSON.stringify({ state, queue, batch }));
  }

  function nextRequest() {
    batch ??= { id: crypto.randomUUID(), events: queue.splice(0, 200) };
    dirty = queue.length > 0;
    store();
    const events = batch.events.map(({ at, ...event }) => ({ ...event, agoMs: Date.now() - at }));
    return { videoId: video.videoId, batchId: batch.id, state, events };
  }

  async function send() {
    if (sending) return;
    sending = true;
    let progress;
    try {
      do {
        ({ progress } = await callApi('watch', nextRequest()));
        batch = null;
        if (state.done && !progress.done) dirty = true; // หลังบ้านยังไม่ยอมรับว่าดูจบ ส่งใหม่รอบหน้า
        if (dirty || queue.length) store();
        else localStorage.removeItem(key);
      } while (queue.length);
      recorder.onsaved(null, progress.done);
    } catch (err) {
      dirty = true;
      recorder.onsaved(err);
    }
    sending = false;
  }

  // ตอนปิดหน้ารอคำตอบไม่ได้ จึงเก็บชุดนี้ไว้และส่งซ้ำตอนเปิดครั้งหน้า
  function sendLast() {
    if (!dirty && !batch) return;
    const body = JSON.stringify({ ...nextRequest(), action: 'watch', token: sessionStorage.getItem(TOKEN_KEY) });
    navigator.sendBeacon(API_URL, new Blob([body], { type: 'text/plain' }));
  }

  function start() {
    if (!timer) schedule();
  }

  function schedule() {
    timer = setTimeout(async () => {
      if (dirty || batch) await send();
      if (timer) schedule();
    }, sendDelay());
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
  }

  if (local) send();
  return recorder;
}
