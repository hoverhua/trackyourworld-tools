import { Buffer } from 'node:buffer';
import yauzl from 'yauzl';
import { maxFootprintBytes, summarizeFootprints } from './footprints.mjs';

async function readKmz(bytes) {
  const zip = await yauzl.fromBufferPromise(bytes, { autoClose: false });
  try {
    let doc;
    let other;
    let count = 0;
    for await (const entry of zip.eachEntry()) {
      if (!entry.fileName.toLowerCase().endsWith('.kml')) continue;
      count++;
      if (entry.fileName.toLowerCase() === 'doc.kml') {
        if (doc) throw new Error('KMZ 中包含多个 doc.kml。');
        doc = entry;
      }
      other = entry;
    }
    const selected = doc ?? (count === 1 ? other : undefined);
    if (!selected) throw new Error('KMZ 中需要一个 doc.kml 或唯一的 KML 文件。');
    if (selected.uncompressedSize > maxFootprintBytes) throw new Error('解压后的 KML 超出 5 MiB。');
    const chunks = [];
    let length = 0;
    const stream = await zip.openReadStreamPromise(selected);
    for await (const chunk of stream) {
      length += chunk.length;
      if (length > maxFootprintBytes) throw new Error('解压后的 KML 超出 5 MiB。');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks, length);
  } finally {
    zip.close();
  }
}

export async function summarizeFootprintBytes(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length > maxFootprintBytes) throw new Error('文件应在 5 MiB 以内。');
  const data = bytes[0] === 0x50 && bytes[1] === 0x4b ? await readKmz(bytes) : bytes;
  return summarizeFootprints(new TextDecoder('utf-8', { fatal: true }).decode(data));
}
