// ทดสอบส่วนคิดของฟอร์มครู: เลขไทย การล็อกระหว่างบันทึก และข้อความที่ลืมกดเพิ่ม
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = vm.createContext({});
for (const file of ['score', 'mission-edit']) vm.runInContext(readFileSync(new URL(`../docs/js/${file}.js`, import.meta.url), 'utf8'), page);
const { arabicDigits, whileLocked, checkLeftover } = vm.runInContext('({ arabicDigits, whileLocked, checkLeftover })', page);

test('เลขไทยเป็นเลขอารบิก ตัวอื่นไม่เปลี่ยน', () => {
  assert.equal(arabicDigits('๑๐'), '10');
  assert.equal(arabicDigits('8-ค'), '8-ค');
});

test('ล็อกระหว่างบันทึก และปลดเสมอแม้บันทึกไม่สำเร็จ', async () => {
  const box = { inert: false };
  assert.equal(await whileLocked(box, async () => box.inert), true);
  assert.equal(box.inert, false);
  await assert.rejects(whileLocked(box, async () => { throw new Error('เน็ตหลุด'); }), /เน็ตหลุด/);
  assert.equal(box.inert, false);
});

test('ลืมกดเพิ่ม: หยุดก่อนบันทึก ยกเว้นช่องว่างหรือช่องที่ซ่อนอยู่', () => {
  const box = (value, hidden) => ({ value, dataset: { leftover: 'ยังไม่ได้เพิ่ม' }, focus() {}, closest: (query) => (query === '[hidden]' && hidden ? {} : null) });
  const form = (...boxes) => ({ querySelectorAll: () => boxes });
  checkLeftover(form(box(' '), box('https://youtu.be/x', true)));
  assert.throws(() => checkLeftover(form(box(''), box('https://youtu.be/x'))), /ยังไม่ได้เพิ่ม/);
});
