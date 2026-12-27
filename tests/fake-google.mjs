// บริการของกูเกิลแบบจำลอง ใช้ร่วมกันทุกไฟล์ทดสอบ
import { createHmac, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const CLIENT_ID = 'client-for-test';
export const TEACHER = 'teacher@klubpet.ac.th';

let unsaved = false; // มีค่าที่เขียนแล้วแต่ยังไม่ flush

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
    deleteRow: (row) => { unsaved = true; rows.splice(row - 1, 1); },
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
          unsaved = true;
          values.forEach((v, i) => { rows[row - 1 + i] = [...v]; });
          return { setFontWeight() {} };
        },
      };
    },
  };
}

export function system({ name = 'ห้องเรียนออนไลน์ (ทดลอง) - ฐานข้อมูล', claims = {}, status = 200 } = {}) {
  const sheets = new Map([['Settings', fakeSheet([['key', 'value'], ['teacher_email', TEACHER], ['files_folder', 'https://drive.google.com/drive/folders/folder-id-for-testing-only'], ['backup_folder', 'backup-id-for-testing-only']])]]);
  const cache = new Map();
  const props = new Map([['SHEET_ID', 'sheet']]);
  const files = [];
  const lock = { held: false };
  const hooks = {}; // ให้ชุดทดสอบแทรกเหตุการณ์ก่อนได้ล็อก หรือให้เขียนชีตล้มเหลว
  const google = { claims, status };
  // แต่ละชีตในไดรฟ์จำลองเป็นหนึ่งไฟล์ ทำสำเนาแล้วได้ชุดแท็บแยกกันจริง
  const makeDb = (id, dbName, tabs) => ({
    tabs,
    getId: () => id,
    getName: () => dbName,
    getUrl: () => id,
    getSheets: () => [...tabs.values()],
    getSheetByName: (n) => tabs.get(n) ?? null,
    insertSheet: (n) => { tabs.set(n, fakeSheet([])); return tabs.get(n); },
  });
  const dbs = new Map([['sheet', makeDb('sheet', name, sheets)]]);
  const folders = new Map();
  const iterator = (list) => { const left = [...list]; return { hasNext: () => left.length > 0, next: () => left.shift() }; };
  const driveFile = (id, fileName) => {
    const file = { trashed: false, getId: () => id, getName: () => file.name, setName: (n) => { file.name = n; }, name: fileName, getBlob: () => files[id], setTrashed: (t) => { file.trashed = t; },
      makeCopy: (copyName, folder) => {
        const source = dbs.get(id);
        const copyId = `copy${++copies}`;
        if (source) dbs.set(copyId, makeDb(copyId, copyName, new Map([...source.tabs].map(([n, s]) => [n, fakeSheet(s.rows.slice(0, hooks.copyRows).map((r) => [...r]))]))));
        const copy = driveFile(copyId, copyName);
        folder.items.push(copy);
        return copy;
      } };
    return file;
  };
  let copies = 0;
  const folder = (id) => {
    if (!folders.has(id)) {
      const inside = new Map();
      const items = [];
      folders.set(id, { items, getId: () => id, getFiles: () => iterator(items.filter((f) => !f.trashed)), getFolders: () => iterator(inside.values()),
        getFoldersByName: (n) => iterator(inside.has(n) ? [inside.get(n)] : []),
        createFolder: (n) => { inside.set(n, folder(`folder ${n} in ${id}`)); return inside.get(n); },
        createFile: (blob) => { files.push(Object.assign(blob, { inLock: lock.held })); const file = driveFile(String(files.length - 1), blob.fileName); items.push(file); return file; } });
    }
    return folders.get(id);
  };
  const context = vm.createContext({
    console: { error(e) { system.lastError = e; }, log() {} },
    CacheService: { getScriptCache: () => ({ get: (k) => { hooks.gets = (hooks.gets || 0) + 1; return cache.get(k) ?? null; }, put: (k, v) => cache.set(k, String(v)), remove: (k) => cache.delete(k),
      getAll: (keys) => Object.fromEntries(keys.filter((k) => cache.has(k)).map((k) => [k, cache.get(k)])), putAll: (all) => Object.entries(all).forEach(([k, v]) => cache.set(k, v)), removeAll: (keys) => keys.forEach((k) => cache.delete(k)) }) },
    ContentService: { MimeType: {}, createTextOutput: (text) => ({ setMimeType: () => text }) },
    DriveApp: {
      getFolderById: folder,
      getRootFolder: () => folder('root'),
      getFileById: (id) => driveFile(id, dbs.get(id)?.getName()),
    },
    LockService: { getScriptLock: () => ({ tryLock() { if (lock.held) return false; hooks.beforeLock?.(); lock.held = true; return true; }, waitLock() { hooks.beforeWait?.(); if (lock.held) throw new Error('ล็อกซ้อนล็อก'); lock.held = true; }, releaseLock() { lock.held = false; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v) }) },
    SpreadsheetApp: { openById: (id) => dbs.get(id), flush() { if (unsaved) hooks.onFlush?.(); unsaved = false; } },
    Sheets: { Spreadsheets: { Values: { batchGet: (id, { ranges }) => {
      if (hooks.sheetsBusy) throw new Error('Quota exceeded');
      hooks.reads = (hooks.reads || 0) + 1;
      if (unsaved) return { valueRanges: ranges.map(() => ({ values: [['อ่านก่อน flush']] })) };
      const trim = (row) => row.slice(0, row.findLastIndex((v) => v !== '') + 1);
      return { valueRanges: ranges.map((n) => ({ values: dbs.get(id).tabs.get(n).rows.map(trim) })) };
    } } } },
    UrlFetchApp: { fetch: () => ({ getResponseCode: () => google.status, getContentText: () => JSON.stringify(google.claims) }) },
    Utilities: {
      Charset: { UTF_8: 'utf8' },
      getUuid: randomUUID,
      formatDate: (date) => new Date(date.getTime() + 7 * 3600e3).toISOString().slice(0, 19) + '+07:00',
      computeHmacSha256Signature: (value, key) => createHmac('sha256', key).update(value, 'utf8').digest(),
      base64Encode: (bytes) => Buffer.from(bytes).toString('base64'),
      base64Decode: (text) => Buffer.from(text, 'base64'),
      newBlob: (bytes, type, fileName) => ({ fileName, getBytes: () => bytes, getContentType: () => type }),
    },
  });
  for (const file of ['schema', 'sample', 'db', 'auth', 'roster', 'video', 'lessons', 'content', 'mission', 'score', 'test', 'overview', 'export', 'backup', 'usage', 'Code']) {
    const code = readFileSync(new URL(`../apps-script/${file}.gs`, import.meta.url), 'utf8');
    vm.runInContext(code.replace(/GOOGLE_CLIENT_ID = '.*?'/, `GOOGLE_CLIENT_ID = '${CLIENT_ID}'`), context);
  }
  const run = (code) => vm.runInContext(code, context);
  const table = (n) => {
    const [header, ...rows] = sheets.get(n).rows;
    return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
  };
  const call = (req) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(req) } }));
  return { hooks, sheets, cache, files, dbs, props, folder, google, run, table, call };
}
