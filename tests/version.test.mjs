// กันลืมเปลี่ยนรหัสรุ่น ซึ่งทำให้เครื่องนักเรียนยังใช้ไฟล์เก่า
import assert from 'node:assert/strict';
import test from 'node:test';
import { readIndex, stamp } from './version.mjs';

test('รหัสรุ่นใน index.html ตรงกับไฟล์ปัจจุบัน และทุกไฟล์มีรหัสรุ่น', () => {
  const html = readIndex();
  assert.equal(html, stamp(html), 'รัน node tests/version.mjs ก่อน commit');
  assert.doesNotMatch(html, /(src="js\/|href="css\/)[^"?]+"/);
});
