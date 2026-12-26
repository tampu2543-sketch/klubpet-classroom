// ทดสอบการแยกคำถามที่ครูวางหลายข้อพร้อมกัน
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({});
vm.runInContext(readFileSync(new URL('../docs/js/mission-edit.js', import.meta.url), 'utf8'), context);
const parse = (text) => JSON.parse(JSON.stringify(context.parseQuestions(text)));

test('แยกข้อ ตัวเลือก และข้อที่ถูก ทั้งดอกจันหน้าและหลังตัวอักษร', () => {
  assert.deepEqual(parse('1. หนึ่งบวกหนึ่ง\r\nก. 1\r\n*ข. 2\n\nข้อ 2) ข้อใดถูก\nก) * ใช่\nข) ไม่ใช่'), [
    { question: 'หนึ่งบวกหนึ่ง', options: ['1', '2'], answer: 1 }, { question: 'ข้อใดถูก', options: ['ใช่', 'ไม่ใช่'], answer: 0 }]);
});

test('คำถามหลายบรรทัดรวมเป็นข้อเดียว เลขทศนิยมไม่ใช่เลขข้อ และไม่เดาเฉลยให้', () => {
  assert.deepEqual(parse('1. เดินไป\n1.5 เมตร แล้วหยุด\nก. ใช่\nข. ไม่'), [{ question: 'เดินไป 1.5 เมตร แล้วหยุด', options: ['ใช่', 'ไม่'], answer: -1 }]);
  assert.deepEqual(parse('  \n'), []);
});
