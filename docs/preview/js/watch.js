// กติกาการดูวิดีโอ: รอบแรกห้ามกรอไปข้างหน้าเกินจุดที่ดูมาไกลสุด ดูจบแล้วกรอได้อิสระ
// เวลา (time) เป็นมิลลิวินาที ตำแหน่ง (sec) เป็นวินาที ฟังก์ชันที่คืนตัวเลข = ให้ตัวเล่นกลับไปตำแหน่งนั้น

const SEEK_SLACK_SEC = 1.5;
const END_SLACK_SEC = 3;
const PULL_BACK_MS = 3000;

function createWatch(state, addEvent) {
  let previous = null;
  let pullUntil = 0; // กำลังรอยูทูบกลับไปจุดเดิม
  let viewing = false; // นับการดูรอบนี้แล้ว

  const isAhead = (sec) => !state.done && sec > state.maxSec + SEEK_SLACK_SEC;

  function skip(from, to, time) {
    state.skipAttempts++;
    addEvent('skip', from, to);
    return pullBack(time);
  }

  function pullBack(time) {
    pullUntil = time + PULL_BACK_MS;
    previous = null;
    return state.maxSec;
  }

  return {
    play(sec, time) {
      if (!viewing && (state.done || !state.views)) state.views++;
      viewing = true;
      previous = isAhead(sec) ? null : { sec, time };
      addEvent('play', sec, sec);
    },

    // เรียกถี่ ๆ ระหว่างเล่น
    tick(sec, time) {
      const ahead = isAhead(sec);
      if (pullUntil) {
        if (ahead) return time > pullUntil ? pullBack(time) : null;
        pullUntil = 0;
      }
      const moved = previous ? sec - previous.sec : 0;
      const elapsed = previous ? (time - previous.time) / 1000 : 0;
      // เกินจุดไกลสุดได้เฉพาะเมื่อเล่นต่อเนื่องตามเวลาจริง
      if (ahead && !(previous && moved <= elapsed + SEEK_SLACK_SEC)) return skip(state.lastSec, sec, time);
      state.watchedSec += Math.max(0, Math.min(moved, elapsed));
      state.maxSec = Math.max(state.maxSec, sec);
      state.lastSec = sec;
      previous = { sec, time };
      return null;
    },

    // นักเรียนเลื่อนแถบเวลา คืนตำแหน่งที่ไปได้
    seek(sec, time) {
      if (isAhead(sec)) return skip(state.lastSec, sec, time);
      previous = { sec, time };
      state.lastSec = sec;
      return sec;
    },

    stop(type, sec) {
      previous = null;
      addEvent(type, sec, sec);
    },

    // ยูทูบแจ้งว่าจบ คืน null ถ้าดูจบจริง
    end(duration, time) {
      const back = this.tick(duration, time);
      if (back !== null) return back;
      if (!state.done && state.maxSec < duration - END_SLACK_SEC) return state.maxSec;
      state.done = true;
      state.lastSec = 0;
      viewing = false;
      previous = null;
      addEvent('end', duration, duration);
      return null;
    },
  };
}
