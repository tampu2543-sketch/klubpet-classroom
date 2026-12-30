// ทดสอบการบันทึกคะแนนเบื้องหลังของหน้าตรวจชิ้นงาน
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = vm.createContext({ sessionStorage: { getItem: () => 'token' }, TOKEN_KEY: 'token' });
vm.runInContext(readFileSync(new URL('../docs/js/score.js', import.meta.url), 'utf8'), page);
const saveQueue = vm.runInContext('saveQueue', page);
const settle = () => vm.runInContext('scoreSaves', page);
const item = (studentId, score) => ({ row: { studentId, score } });
const ids = (items) => items.map((i) => i.row.studentId).join();

test('ส่งทีละคนตามลำดับ แก้คนเดิมระหว่างบันทึกแล้วค่าล่าสุดชนะ', async () => {
  const sent = [];
  let active = 0;
  const queue = saveQueue(async ({ row }) => {
    assert.equal(++active, 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    sent.push(row.studentId + ':' + row.score);
  }, () => {});
  queue.add(item('1', 8));
  queue.add(item('2', 5));
  queue.add(item('1', 9));
  await settle();
  assert.equal(sent[0], '1:8');
  assert.equal(sent.filter((s) => s.startsWith('1:')).at(-1), '1:9');
  assert.equal(sent.length, 3);
  assert.equal(queue.waiting().length + queue.failed().length, 0);
});

test('เน็ตหลุดแล้วทุกคนที่รออยู่ขึ้นว่าไม่สำเร็จ ลองใหม่แล้วส่งครบ', async () => {
  let offline = true;
  let tries = 0;
  const queue = saveQueue(async () => {
    tries++;
    await null;
    if (offline) throw Object.assign(new Error('เน็ตหลุด'), { retry: true });
  }, () => {});
  ['1', '2', '3'].forEach((id) => queue.add(item(id, 1)));
  await settle();
  assert.equal(ids(queue.failed()), '2,3,1');
  assert.equal(tries, 1);
  offline = false;
  queue.retry();
  await settle();
  assert.equal(queue.failed().length, 0);
});

test('คนเดียวไม่ผ่าน คนอื่นยังบันทึก และคนนั้นยังค้างพร้อมเหตุผล', async () => {
  const queue = saveQueue(async ({ row }) => {
    await null;
    if (row.studentId === '2') throw new Error('ไม่พบฉบับที่ตรวจ');
  }, () => {});
  ['1', '2', '3'].forEach((id) => queue.add(item(id, 1)));
  await settle();
  assert.equal(ids(queue.failed()), '2');
  assert.equal(queue.get('2').error, 'ไม่พบฉบับที่ตรวจ');
});

test('คนที่ระบบขัดข้องทุกครั้งไม่ขวางคนอื่นตอนลองใหม่', async () => {
  const queue = saveQueue(async ({ row }) => {
    await null;
    if (row.studentId === '1') throw Object.assign(new Error('ระบบขัดข้อง'), { retry: true });
  }, () => {});
  ['1', '2', '3'].forEach((id) => queue.add(item(id, 1)));
  await settle();
  queue.retry();
  await settle();
  assert.equal(ids(queue.failed()), '1');
});
