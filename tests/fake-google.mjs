// บริการของกูเกิลแบบจำลอง ใช้ร่วมกันทุกไฟล์ทดสอบ
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const CLIENT_ID = 'client-for-test';
export const TEACHER = 'teacher@klubpet.ac.th';

function fakeSheet(rows) {
  let columns = 26;
  let maxRows = 1000;
  const get = (r, c) => rows[r]?.[c] ?? '';
  return {
    rows,
    getMaxColumns: () => columns,
    getMaxRows: () => maxRows,
    insertRowsAfter: (after, count) => { maxRows += count; },
    getLastColumn: () => Math.max(...rows.map((r) => r.length)),
    getLastRow: () => rows.length,
    getDataRange: () => ({ getValues: () => rows.map((r) => [...r]) }),
    deleteColumns: (start, count) => { columns -= count; },
    setFrozenRows() {},
    getRange(row, col, height = 1, width = 1) {
      if (typeof row === 'string') {
        const find = (id) => rows.find((r) => r[0] === id) ?? null;
        return { setValue() {}, createTextFinder: (id) => ({ matchEntireCell: () => ({ findNext: () => find(id) }) }) };
      }
      return {
        getValues: () => Array.from({ length: height }, (_, i) => Array.from({ length: width }, (_, j) => get(row - 1 + i, col - 1 + j))),
        setNumberFormat() {},
        setValues(values) {
          if (row + height - 1 > maxRows) throw new Error('เกินขอบชีต');
          if (values.length !== height || values.some((v) => v.length !== width || v.includes(undefined))) throw new Error('setValues ขนาดหรือค่าไม่ถูกต้อง');
          values.forEach((v, i) => { rows[row - 1 + i] = [...v]; });
          return { setFontWeight() {} };
        },
      };
    },
  };
}

export function system({ name = 'ห้องเรียนออนไลน์ (ทดลอง) - ฐานข้อมูล', claims = {}, status = 200 } = {}) {
  const sheets = new Map([['Settings', fakeSheet([['key', 'value'], ['teacher_email', TEACHER], ['files_folder', 'https://drive.google.com/drive/folders/folder-id-for-testing-only']])]]);
  const cache = new Map();
  const props = new Map([['SHEET_ID', 'sheet']]);
  const files = [];
  const lock = { held: false };
  const hooks = {}; // ให้ชุดทดสอบแทรกเหตุการณ์ก่อนได้ล็อก หรือให้เขียนชีตล้มเหลว
  const google = { claims, status };
  const db = {
    getName: () => name,
    getSheets: () => [...sheets.values()],
    getSheetByName: (n) => sheets.get(n) ?? null,
    insertSheet: (n) => { sheets.set(n, fakeSheet([])); return sheets.get(n); },
  };
  const context = vm.createContext({
    console: { error(e) { system.lastError = e; }, log() {} },
    CacheService: { getScriptCache: () => ({ get: (k) => cache.get(k) ?? null, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k),
      getAll: (keys) => Object.fromEntries(keys.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])), putAll: (all) => Object.entries(all).forEach(([k, v]) => cache.set(k, v)), removeAll: (keys) => keys.forEach((k) => cache.delete(k)) }) },
    ContentService: { MimeType: {}, createTextOutput: (text) => ({ setMimeType: () => text }) },
    DriveApp: {
      getFolderById: () => ({
        createFile: (blob) => { files.push(Object.assign(blob, { inLock: lock.held })); return { getId: () => String(files.length - 1) }; },
        createFolder: (folder) => ({ getId: () => 'folder ' + folder }),
      }),
      getFileById: (id) => ({ getBlob: () => files[id] }),
    },
    LockService: { getScriptLock: () => ({ tryLock() { if (lock.held) return false; hooks.beforeLock?.(); lock.held = true; return true; }, waitLock() { if (lock.held) throw new Error('ล็อกซ้อนล็อก'); lock.held = true; }, releaseLock() { lock.held = false; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    SpreadsheetApp: { openById: () => db, flush() { hooks.onFlush?.(); } },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => google.status, getContentText: () => JSON.stringify(google.claims) }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' },
      getUuid: randomUUID,
      formatDate: (date) => new Date(date.getTime() + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00',
      computeHmacSha256Signature: (value, key) => createHmac('sha256', key).update(value, 'utf8').digest(),
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      base64Decode: (text) => Buffer.from(text, 'base64'),
      newBlob: (bytes, type) => ({ getBytes: () => bytes, getContentType: () => type }),
    },
  });
  for (const file of ['schema', 'sample', 'db', 'auth', 'roster', 'video', 'lessons', 'content', 'mission', 'score', 'test', 'overview', 'usage', 'Code']) {
    const code = readFileSync(new URL(`../apps-script/${file}.gs`, import.meta.url), 'utf8');
    vm.runInContext(code.replace(/GOOGLE_CLIENT_ID = '.*?'/, `GOOGLE_CLIENT_ID = '${CLIENT_ID}'`), context);
  }
  const run = (code) => vm.runInContext(code, context);
  const table = (n) => {
    const [header, ...rows] = sheets.get(n).rows;
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
  };
  const call = (req) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(req) } }));
  return { hooks, sheets, cache, files, google, run, table, call };
}
