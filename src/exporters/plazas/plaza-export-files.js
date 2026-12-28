// Store-only ZIP for browsers without the directory picker. The usual Chromium
// path writes the four ordinary files into a user-selected folder.
const table = Uint32Array.from({ length: 256 }, (_, i) => {
  let crc = i;
  for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  return crc >>> 0;
});
function checksum(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function header(length, fields) {
  const bytes = new Uint8Array(length), view = new DataView(bytes.buffer);
  for (const [offset, value, size] of fields) size === 2 ? view.setUint16(offset, value, true) : view.setUint32(offset, value, true);
  return bytes;
}
export async function makePlazaZip(files) {
  const local = [], central = [], encoder = new TextEncoder();
  let offset = 0, centralSize = 0;
  for (const file of files) {
    const name = encoder.encode(file.name), data = new Uint8Array(await file.blob.arrayBuffer()), crc = checksum(data);
    const l = header(30, [[0, 0x04034b50, 4], [4, 20, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, name.length, 2]]);
    const c = header(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4],
      [28, name.length, 2], [42, offset, 4]]);
    local.push(l, name, data); central.push(c, name);
    offset += l.length + name.length + data.length; centralSize += c.length + name.length;
  }
  const end = header(22, [[0, 0x06054b50, 4], [8, files.length, 2], [10, files.length, 2], [12, centralSize, 4], [16, offset, 4]]);
  return new Blob([...local, ...central, end], { type: 'application/zip' });
}

export async function selectPlazaDestination(seed, kind='plazas') {
  const name = 'CHUGGA-'+kind+'-' + String(seed).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 50) + '-' +
    new Date().toISOString().replace(/[:.]/g, '-');
  if (typeof window.showDirectoryPicker === 'function') {
    try {
      const directory = await window.showDirectoryPicker({ id: kind==='plazas'?'chugga-plaza-exports':kind==='roads'?'chugga-road-exports':'chugga-park-exports', mode: 'readwrite' });
      return { directory, name };
    } catch (error) { if (error.name !== 'SecurityError' && error.name !== 'NotSupportedError') throw error; }
  }
  if (typeof window.showSaveFilePicker === 'function') {
    try {
      const file = await window.showSaveFilePicker({ suggestedName: name + '.zip',
        types: [{ description: kind==='plazas'?'Plaza dataset':kind==='roads'?'Road dataset':'Park dataset', accept: { 'application/zip': ['.zip'] } }] });
      return { file, name };
    } catch (error) { if (error.name !== 'SecurityError' && error.name !== 'NotSupportedError') throw error; }
  }
  return { name };
}

export async function savePlazaFiles(destination, files) {
  const write = async (handle, blob) => {
    const stream = await handle.createWritable();
    try { await stream.write(blob); await stream.close(); }
    catch (error) { await stream.abort().catch(() => {}); throw error; }
  };
  if (destination.directory) {
    const folder = await destination.directory.getDirectoryHandle(destination.name, { create: true });
    for (const file of files) await write(await folder.getFileHandle(file.name, { create: true }), file.blob);
    return destination.name;
  }
  const archive = await makePlazaZip(files);
  if (destination.file) await write(destination.file, archive);
  else {
    const url = URL.createObjectURL(archive), anchor = document.createElement('a');
    anchor.href = url; anchor.download = destination.name + '.zip'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  return destination.name + '.zip';
}
