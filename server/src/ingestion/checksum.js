import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MANIFEST } from './csv-reader.js';

/** SHA-256 over every CSV in manifest order. An unchanged dataset gives an unchanged checksum, so it is not imported twice. */
export function datasetChecksum(dataDir) {
  const h = crypto.createHash('sha256');
  for (const m of MANIFEST) { h.update(m.name); h.update(fs.readFileSync(path.join(dataDir, m.dir, `${m.name}.csv`))); }
  return h.digest('hex');
}
