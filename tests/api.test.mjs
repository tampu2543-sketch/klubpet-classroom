// ทดสอบตัวเรียกหลังบ้านของหน้าเว็บ: เซสชันที่ใช้ส่ง และการพาไปหน้าเข้าสู่ระบบ
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function page(reply) {
  const stored = new Map([['token_test', 'now']]);
  const sent = [];
  const logins = [];
  const context = vm.createContext({
    crypto, setTimeout, ENV: 'test', API_URL: '/api', showLogin: (text) => logins.push(text),
    sessionStorage: { getItem: (key) => stored.get(key) ?? null },
    fetch: async (url, { body }) => { sent.push(JSON.parse(body)); return { json: async () => reply }; },
  });
  vm.runInContext(readFileSync(new URL('../docs/js/api.js', import.meta.url), 'utf8'), context);
  return { run: (code) => vm.runInContext(code, context), stored, sent, logins };
}

test('คะแนนที่บันทึกต่อหลังออกจากระบบ ส่งด้วยเซสชันที่เริ่มบันทึก', async () => {
  const { run, stored, sent } = page({ ok: true, data: 'ok' });
  stored.delete('token_test');
  await run("saveApi('saveScores', { rows: [] }, 'before')");
  assert.deepEqual([sent[0].token, sent[0].action, typeof sent[0].requestId], ['before', 'saveScores', 'string']);
});

test('เซสชันเก่าหมดเวลา ไม่ไล่คนที่ล็อกอินอยู่ออก', async () => {
  const { run, logins } = page({ ok: false, expired: true, error: 'หมดเวลา' });
  await assert.rejects(run("callApi('saveScores', {}, 'before')"));
  assert.deepEqual(logins, []);
  await assert.rejects(run("callApi('lessons')"));
  assert.deepEqual(logins, ['หมดเวลา']);
});
