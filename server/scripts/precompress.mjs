/** Leaves .br and .gz copies next to every text file worth it, so the server never compresses them while a fan waits. */
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { brotliCompressSync, constants, gzipSync } from 'zlib';

const root = process.argv[2];
let files = 0, before = 0, after = 0;
for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile() || !/\.(js|css|svg|json|txt|glb|wasm)$/.test(entry.name)) continue;
  const file = path.join(entry.parentPath, entry.name);
  const data = readFileSync(file);
  if (data.length < 1024) continue;
  const br = brotliCompressSync(data, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: data.length } });
  if (br.length > data.length * 0.95) continue;
  writeFileSync(`${file}.br`, br);
  writeFileSync(`${file}.gz`, gzipSync(data, { level: 9 }));
  files++; before += data.length; after += br.length;
}
console.log(`${files} files: ${Math.round(before / 1024)} KB, ${Math.round(after / 1024)} KB with brotli`);
