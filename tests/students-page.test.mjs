// ทดสอบส่วนคิดของหน้านักเรียนและห้อง: กล่องรหัสผ่าน และไฟล์ที่เลือกมานำเข้า
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const page = vm.createContext({ TextDecoder });
vm.runInContext(readFileSync(new URL('../docs/js/students.js', import.meta.url), 'utf8'), page);
const run = (code) => vm.runInContext(code, page);
const accounts = () => JSON.parse(run('JSON.stringify([newAccounts, accountsCopied])'));

test('กล่องรหัสผ่าน: เก็บรหัสล่าสุดของแต่ละคน และล้างได้หมด', () => {
  run("keepPasswords([['S1', 'หนึ่ง', 'old-pass'], ['S2', 'สอง', 'two-pass']])");
  run("accountsCopied = true; keepPasswords([['S1', 'หนึ่ง', 'new-pass']])");
  assert.deepEqual(accounts(), [[['S2', 'สอง', 'two-pass'], ['S1', 'หนึ่ง', 'new-pass']], false]);
  run('accountsCopied = true; keepPasswords([])');
  assert.equal(accounts()[1], true);
  run("importDraft.text = '1,หนึ่ง'; rosterNote = 'x'; forgetStudentsPage()");
  assert.deepEqual(accounts(), [[], true]);
  assert.equal(run('importDraft.text + rosterNote'), '');
});

test('ไฟล์นำเข้า: รับข้อความไทยทั้งสองรหัส ไม่รับ Excel และรูปภาพ', () => {
  page.isText = (bytes) => { page.bytes = Uint8Array.from(bytes).buffer; return run('isTextFile(bytes)'); };
  assert.equal(page.isText(new TextEncoder().encode('\uFEFFรหัส,ชื่อ\t\r\n1,หนึ่ง')), true);
  assert.equal(page.isText([0xA1, 0xD2, 0x2C, 0x31, 0x0D, 0x0A]), true); // windows-874
  assert.equal(page.isText([0x50, 0x4B, 3, 4, 0x14, 0]), false); // xlsx
  assert.equal(page.isText([0x89, 0x50, 0x4E, 0x47, 13, 10, 0x1A, 10, 0]), false); // png
  assert.equal(page.isText([0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10]), false); // jpg
});
