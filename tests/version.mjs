// ใส่รหัสรุ่นของไฟล์หน้าเว็บใน docs/index.html ให้เครื่องนักเรียนโหลดไฟล์ใหม่ทันที รันก่อน commit: node tests/version.mjs
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const docs = new URL('../docs/', import.meta.url);
const index = new URL('index.html', docs);

export const readIndex = () => readFileSync(index, 'utf8');

export function stamp(html) {
  const text = (content) => content.replace(/\r/g, ''); // Windows กับ git ใช้ท้ายบรรทัดต่างกัน รหัสรุ่นต้องเท่ากัน
  const setVersion = (version) => html.replace(/data-version="\w+"/, `data-version="${version}"`).replace(/\?v=\w+/g, `?v=${version}`);
  const hash = createHash('sha256').update(text(setVersion('0')));
  for (const folder of ['css/', 'js/']) {
    for (const file of readdirSync(new URL(folder, docs)).sort()) hash.update(text(readFileSync(new URL(folder + file, docs), 'utf8')));
  }
  return setVersion(hash.digest('hex').slice(0, 10));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) writeFileSync(index, stamp(readIndex()));
