// ทดสอบการตรวจสิทธิ์และการกันบันทึกซ้ำ โดยจำลองบริการของกูเกิล
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const CLIENT_ID = 'client-for-test';
const TEACHER = 'teacher@klubpet.ac.th';

function backend(claims, status = 200) {
  const cache = new Map([['settings', JSON.stringify({ teacher_email: TEACHER })]]);
  const rows = [['request_id', 'created_at']];
  const sheet = {
    getRange: () => ({
      createTextFinder: (id) => ({ matchEntireCell: () => ({ findNext: () => rows.find((r) => r[0] === id) || null }) }),
      getValues: () => rows.map((r) => [r[0]]),
    }),
    appendRow: (row) => rows.push(row),
  };
  let uuid = 0;
  const context = vm.createContext({
    console: { error() {}, log() {} },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, v) }) },
    ContentService: { MimeType: {}, createTextOutput: (text) => ({ setMimeType: () => text }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => 'sheet' }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => sheet }), flush() {} },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => status, getContentText: () => JSON.stringify(claims) }) },
    Utilities: { getUuid: () => `uuid-${++uuid}`, formatDate: () => 'now' },
  });
  for (const file of ['auth', 'db', 'setup', 'Code']) {
    const code = readFileSync(new URL(`../apps-script/${file}.gs`, import.meta.url), 'utf8');
    vm.runInContext(code.replace(/GOOGLE_CLIENT_ID = '.*?'/, `GOOGLE_CLIENT_ID = '${CLIENT_ID}'`), context);
  }
  const call = (req) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(req) } }));
  return { call, rows };
}

const claimsFor = (email, extra = {}) => ({
  aud: CLIENT_ID,
  iss: 'https://accounts.google.com',
  exp: String(Math.floor(Date.now() / 1000) + 600),
  email,
  email_verified: 'true',
  hd: 'klubpet.ac.th',
  ...extra,
});

const login = (claims, status) => {
  const api = backend(claims, status);
  return { ...api, reply: api.call({ action: 'loginGoogle', idToken: 'x' }) };
};

test('แยกครูกับนักเรียนจากอีเมลในโทเค็น', () => {
  assert.equal(login(claimsFor('Teacher@klubpet.ac.th')).reply.data.user.role, 'teacher');
  assert.equal(login(claimsFor('kid@klubpet.ac.th')).reply.data.user.role, 'student');
});

test('ปฏิเสธโทเค็นที่ไม่ถูกต้อง', () => {
  const bad = [{ aud: 'other' }, { iss: 'evil.com' }, { exp: '1' }, { email_verified: 'false' }, { hd: 'gmail.com' }, { hd: undefined }];
  for (const extra of bad) assert.equal(login(claimsFor(TEACHER, extra)).reply.ok, false, JSON.stringify(extra));
  assert.equal(login({}, 400).reply.ok, false);
});

test('กูเกิลขัดข้องให้ส่งซ้ำได้', () => {
  assert.equal(login({}, 503).reply.retry, true);
});

test('ไม่มีเซสชันเรียกข้อมูลไม่ได้', () => {
  const { call } = backend({});
  for (const action of ['whoami', 'loadTest', 'checkFolders']) assert.equal(call({ action, token: 'fake' }).ok, false);
});

test('นักเรียนเรียกคำสั่งของครูไม่ได้', () => {
  const { call, reply, rows } = login(claimsFor('kid@klubpet.ac.th'));
  assert.equal(call({ action: 'loadTest', token: reply.data.token, requestId: 'request-1' }).ok, false);
  assert.equal(rows.length, 1);
});

test('คำสั่งแปลกปลอมถูกปฏิเสธ', () => {
  const { call, reply } = login(claimsFor(TEACHER));
  for (const action of ['constructor', '__proto__', 'nope']) assert.equal(call({ action, token: reply.data.token }).ok, false);
});

test('ส่งคำขอเดิมซ้ำแล้วบันทึกแถวเดียว', () => {
  const { call, reply, rows } = login(claimsFor(TEACHER));
  const req = { action: 'loadTest', token: reply.data.token, requestId: 'run-0001-1' };
  assert.equal(call(req).ok, true);
  assert.equal(call(req).ok, true);
  assert.equal(rows.length, 2);
  assert.equal(call({ action: 'loadTestCount', token: reply.data.token, runId: 'run-0001' }).data.rows, 1);
});
