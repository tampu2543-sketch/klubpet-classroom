// ห้องเรียนจำลองพร้อมครูและนักเรียน ใช้ร่วมกันทุกไฟล์ทดสอบ
import assert from 'node:assert/strict';
import { CLIENT_ID, system, TEACHER } from './fake-google.mjs';

export const claimsFor = (email, extra = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  exp: String(Math.floor(Date.now() / 1000) + 600),
  email,
  email_verified: 'true',
  hd: 'klubpet.ac.th',
  ...extra,
});

let requests = 0;
export const kid = (n, extra = {}) => ({ studentId: `100${n}`, name: `เด็ก ${n}`, nickname: '', email: `kid${n}@klubpet.ac.th`, className: 'ป.4/1', password: `secret-${n}`, ...extra });

export function classroom() {
  const sys = system();
  sys.run('createTables(openDb())');
  const google = (email, extra) => {
    sys.google.claims = claimsFor(email, extra);
    return sys.call({ action: 'loginGoogle', idToken: 'x', requestId: `request-${++requests}`, device: 'tablet' });
  };
  const password = (email, pass) => sys.call({ action: 'loginPassword', email, password: pass, requestId: `request-${++requests}` });
  const teacher = google(TEACHER).data.token;
  const asTeacher = (action, data = {}) => sys.call({ action, token: teacher, requestId: `request-${++requests}`, ...data });
  return { ...sys, web: sys.google, google, password, asTeacher };
}

export function withKids(rows = [kid(1), kid(2)]) {
  const room = classroom();
  assert.equal(room.asTeacher('createClass', { name: 'ป.4/1', subject: 'วิทยาการคำนวณ' }).ok, true);
  const reply = room.asTeacher('importStudents', { rows, inSample: true });
  assert.equal(reply.ok, true, reply.error);
  return room;
}

export const PICTURE = 'data:image/jpeg;base64,' + Buffer.from('picture').toString('base64');
export const CLIP = { youtubeId: 'abcdefghijk', durationSec: 100.6 };
export const CLIP2 = { youtubeId: 'zzzzzzzzzzz', durationSec: 50 };

export const SB3 = { file: 'UEsDBAoAAAA=', fileName: 'งานของฉัน.sb3' };

export function withVideo() {
  const room = withKids();
  const save = (topicId, data) => {
    const reply = room.asTeacher('saveTopic', { topicId, title: 'เรื่อง ' + topicId, summary: 'สรุป', imageSize: 480, fullScore: 10, hasVideo: false, videos: [], ...data });
    assert.equal(reply.ok, true, reply.error);
    const { topics, ...result } = reply.data;
    return result;
  };
  assert.deepEqual(save('T0', { image: PICTURE }), { published: true, missing: [] });
  save('T1', { hasVideo: true, videos: [CLIP] });
  const step = (token, action, topicId, extra) => room.call({ action, token, topicId, requestId: `request-${++requests}`, ...extra });
  const kids = [1, 2].map((n) => room.password(`kid${n}@klubpet.ac.th`, `secret-${n}`).data.token);
  const send = (token, missionId, extra) => step(token, 'submit', '', { missionId, ...extra });
  const missionOf = (topicId, type = 'sb3') => room.table('Missions').find((m) => m.topic_id === topicId && m.type === type && m.active).mission_id;
  const finish = (token, topicId) => {
    step(token, 'viewSummary', topicId);
    step(token, 'accept', topicId);
    const reply = send(token, missionOf(topicId), SB3);
    assert.equal(reply.ok, true, reply.error);
  };
  kids.forEach((token) => finish(token, 'T0'));
  const states = (token) => room.call({ action: 'lessons', token }).data.map((t) => t.state).join(' ');
  const lesson = (token) => room.call({ action: 'lesson', topicId: 'T1', token }).data;
  const videoId = lesson(kids[0]).videos[0].videoId;
  const state = (maxSec, extra = {}) => ({ lastSec: maxSec, maxSec, views: 1, watchedSec: maxSec, skipAttempts: 0, done: false, ...extra });
  const watch = (token, req) => room.call({ action: 'watch', token, videoId, batchId: `batch-${++requests}xx`, state: state(0), events: [], ...req });
  // ย้อนเวลาที่บันทึกล่าสุด เหมือนเวลาผ่านไปแล้ว
  const passed = (sec) => {
    for (const row of room.sheets.get('VideoProgress').rows.slice(1)) row[9] = new Date(Date.now() - sec * 1000 + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00';
  };
  return { ...room, save, send, missionOf, finish, step, states, kids, lesson, videoId, state, watch, passed };
}
export const newRequest = () => `request-${++requests}`;
