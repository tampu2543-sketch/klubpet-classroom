// หน้าครู: ใส่คลิปของเรื่องที่ใช้ทดสอบ ตัวจัดการเรื่องเรียนครบมาในเฟส 4

function youtubeId(link) {
  return link.trim().match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?![\w-])/)?.[1] || '';
}

function managePage() {
  const current = el('p', {}, 'กำลังเปิด...');
  const link = el('input', { type: 'url', required: true, placeholder: 'https://youtu.be/...' });
  const check = el('button', { className: 'btn btn-blue' }, 'เปิดคลิป');
  const save = el('button', { className: 'btn btn-pink', type: 'button', disabled: true }, 'บันทึกและเผยแพร่');
  const screen = el('div', { className: 'screen', hidden: true });
  const message = el('p', { className: 'message', role: 'status' });
  let player = null;
  let timer = null;

  function close() {
    clearInterval(timer);
    player?.destroy?.();
    player = null;
    save.disabled = true;
  }
  leavePage = close;

  async function showCurrent() {
    const { title, videos } = await callApi('lesson', { topicId: TEST_TOPIC });
    current.textContent = `${title}: ${videos.length ? `คลิปที่ใช้อยู่ youtu.be/${videos[0].youtubeId}` : 'ยังไม่มีคลิป'}`;
  }

  async function open(event) {
    event.preventDefault();
    close();
    const id = youtubeId(link.value);
    if (!id) {
      message.textContent = 'ลิงก์นี้ไม่ใช่ลิงก์คลิปยูทูบ';
      return;
    }
    message.textContent = 'กดเล่นคลิปสั้น ๆ เพื่อตรวจว่าเปิดได้ แล้วกดบันทึก';
    await loadYoutube();
    const target = el('div');
    screen.hidden = false;
    screen.replaceChildren(target);
    player = new YT.Player(target, { host: 'https://www.youtube-nocookie.com', videoId: id, playerVars: { playsinline: 1, rel: 0 },
      events: { onError: ({ data }) => { close(); message.textContent = youtubeError(data); } } });
    timer = setInterval(() => { save.disabled = !(player.getDuration?.() > 0 && player.getCurrentTime() > 0); }, TICK_MS);
    save.onclick = () => {
      clearInterval(timer);
      busy(save, message, 'กำลังบันทึก...', async () => {
        await saveApi('saveVideo', { topicId: TEST_TOPIC, youtubeId: id, durationSec: player.getDuration() });
        await showCurrent();
        return 'บันทึกแล้ว นักเรียนเห็นคลิปนี้ทันที';
      });
    };
  }

  showCurrent().catch((err) => { current.textContent = err.message; });
  return el('form', { className: 'panel stack', onsubmit: open }, el('h3', {}, 'คลิปสำหรับทดสอบ'), current,
    el('div', { className: 'row' }, el('label', {}, 'ลิงก์ยูทูบ', link), check), screen, message, el('div', {}, save));
}
