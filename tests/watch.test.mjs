// ทดสอบกติกาการดูวิดีโอในหน้าเว็บ
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

function viewer(saved = {}) {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../docs/js/watch.js', import.meta.url), 'utf8'), context);
  const state = { lastSec: 0, maxSec: 0, views: 0, watchedSec: 0, skipAttempts: 0, done: false, ...saved };
  const events = [];
  const watch = context.createWatch(state, (type, from, to) => events.push([type, from, to]));
  let time = 1000;
  // เล่นจริงตามเวลา ครั้งละครึ่งวินาที
  const run = (from, to) => {
    for (let sec = from; sec <= to; sec += 0.5) {
      time += 500;
      assert.equal(watch.tick(sec, time), null, `ที่วินาที ${sec}`);
    }
  };
  return { state, events, watch, run, now: (add = 0) => (time += add) };
}

test('ดูต่อเนื่องจนจบ ได้สถานะดูจบ เวลาและจำนวนครั้งถูกต้อง', () => {
  const { state, events, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 60);
  assert.equal(watch.end(60, now(500)), null);
  assert.equal(state.done, true);
  assert.equal(state.views, 1);
  assert.equal(state.skipAttempts, 0);
  assert.ok(Math.abs(state.watchedSec - 60) <= 1, String(state.watchedSec));
  assert.deepEqual(events.map((e) => e[0]), ['play', 'end']);
});

test('รอบแรกกระโดดไปข้างหน้า ถูกดึงกลับและนับครั้งเดียว', () => {
  const { state, events, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 10);
  assert.equal(watch.tick(50, now(500)), 10);
  assert.equal(watch.tick(50.5, now(500)), null); // ยูทูบยังไม่ทันถอยกลับ
  assert.equal(state.maxSec, 10);
  run(10, 12);
  assert.equal(state.skipAttempts, 1);
  assert.deepEqual(events[1], ['skip', 10, 50]);
  assert.equal(watch.seek(40, now()), 12);
  assert.equal(state.skipAttempts, 2);
});

test('ถ้ายูทูบไม่ยอมถอยกลับ จะดึงซ้ำโดยไม่นับเพิ่ม', () => {
  const { state, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 5);
  assert.equal(watch.tick(50, now(500)), 5);
  assert.equal(watch.tick(53, now(3500)), 5);
  assert.equal(state.skipAttempts, 1);
  assert.equal(state.maxSec, 5);
});

test('ข้ามไปท้ายคลิปแล้วไม่นับว่าดูจบ', () => {
  const { state, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 10);
  assert.equal(watch.end(60, now(500)), 10);
  assert.equal(state.done, false);
});

test('ถอยหลังได้ และกลับไปถึงจุดไกลสุดได้โดยไม่นับว่ากรอข้าม', () => {
  const { state, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 30);
  assert.equal(watch.seek(5, now()), 5);
  run(5, 8);
  assert.equal(watch.seek(30, now()), 30);
  run(30, 32);
  assert.equal(state.skipAttempts, 0);
  assert.equal(state.maxSec, 32);
});

test('เปิดใหม่แล้วดูต่อจากจุดเดิม ไม่นับเป็นการดูครั้งใหม่', () => {
  const { state, watch, run, now } = viewer({ lastSec: 20, maxSec: 25, views: 1, watchedSec: 25 });
  watch.play(20, now());
  run(20, 30);
  assert.equal(state.views, 1);
  assert.equal(state.skipAttempts, 0);
  assert.equal(state.maxSec, 30);
});

test('เน็ตกระตุกหรือเครื่องช้า ไม่ถูกนับว่ากรอข้าม', () => {
  const { state, watch, run, now } = viewer();
  watch.play(0, now());
  run(0, 5);
  assert.equal(watch.tick(5, now(20000)), null);
  assert.equal(watch.tick(13, now(8000)), null);
  assert.equal(state.skipAttempts, 0);
  assert.ok(state.watchedSec < 14);
});

test('ดูจบแล้วรอบถัดไปกรอได้อิสระ และนับจำนวนครั้งเพิ่ม', () => {
  const { state, watch, run, now } = viewer({ maxSec: 60, views: 1, done: true });
  watch.play(0, now());
  assert.equal(watch.seek(50, now()), 50);
  run(50, 60);
  assert.equal(watch.end(60, now(500)), null);
  watch.play(0, now());
  assert.equal(state.views, 3);
  assert.equal(state.skipAttempts, 0);
});

test('คลิปที่ยูทูบวนเองนับว่าจบ แต่เด็กเลื่อนเองไม่นับ', () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(new URL('../docs/js/watch.js', import.meta.url), 'utf8'), context);
  // ตำแหน่งของตัวเล่นทุกครึ่งวินาที คืนลำดับที่พบว่าวน
  const loopsAt = (positions, seeks = {}) => {
    const check = context.createLoopCheck(20);
    return positions.flatMap((sec, i) => {
      if (i in seeks) check.seek(seeks[i], i * 500);
      return check.tick(sec, i * 500) ? [i] : [];
    });
  };
  assert.deepEqual(loopsAt([18.5, 19, 19.5, 0.2, 0.7]), [3], 'วนเอง');
  assert.deepEqual(loopsAt([1, 1.5, 18, 18.5], { 1: 18 }), [], 'เลื่อนไปท้ายคลิปขณะดูต้นคลิป');
  assert.deepEqual(loopsAt([18, 18.5, 0, 0.5], { 1: 0 }), [], 'เลื่อนกลับต้นคลิป ยูทูบไปถึงช้า');
  assert.deepEqual(loopsAt([1, 18, 18.5, 19, 19.5, 0.1], { 1: 18 }), [5], 'เลื่อนไปท้ายแล้วดูจนวน');
});
