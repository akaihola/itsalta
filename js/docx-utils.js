/**
 * Shared helpers for DOCX web tools.
 * Exposes utilities via `window.DocxUtils`.
 */
(function () {
  const textDecoder = new TextDecoder('utf-8');

  function humanBytes(n) {
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let v = n;
    while (v >= 1024 && i < units.length - 1) {
      v /= 1024;
      i++;
    }
    const decimals = i === 0 ? 0 : 2;
    return `${v.toFixed(decimals)} ${units[i]}`;
  }

  async function setProgress(barEl, value) {
    if (!barEl) return;
    const clamped = Math.max(0, Math.min(100, value));
    barEl.style.width = `${clamped}%`;
    console.log('[setProgress] Progress set to:', clamped);
    await new Promise((res) => setTimeout(res, 120));
  }

  function resetProgress(progressWrapper, barEl) {
    if (progressWrapper) progressWrapper.style.display = 'none';
    if (barEl) barEl.style.width = '0%';
    console.log('[resetProgress] Progress reset');
  }

  function showProgress(progressWrapper) {
    if (progressWrapper) progressWrapper.style.display = 'block';
    console.log('[showProgress] Progress shown');
  }

  function parseZip(arrayBuffer) {
    console.log('[parseZip] Starting with arrayBuffer size:', arrayBuffer.byteLength);
    const view = new DataView(arrayBuffer);
    const len = arrayBuffer.byteLength;
    const eocdOffset = findEndOfCentralDirectory(view);
    if (eocdOffset < 0) {
      throw new Error('Could not locate ZIP Central Directory (missing EOCD).');
    }

    const centralDirSize = view.getUint32(eocdOffset + 12, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);
    const files = [];
    let pos = centralDirOffset;
    const end = centralDirOffset + centralDirSize;
    console.log('[parseZip] Central directory offset:', centralDirOffset, 'size:', centralDirSize);

    while (pos + 46 <= end) {
      const sig = view.getUint32(pos, true);
      if (sig !== 0x02014b50) break;

      const flags = view.getUint16(pos + 8, true);
      const compMethod = view.getUint16(pos + 10, true);
      const compSize = view.getUint32(pos + 20, true);
      const fnameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);
      const fnameStart = pos + 46;
      if (fnameStart + fnameLen > len) break;

      const fnameBytes = new Uint8Array(arrayBuffer, fnameStart, fnameLen);
      const fname = textDecoder.decode(fnameBytes);
      const localHeader = parseLocalFileHeader(view, arrayBuffer, localHeaderOffset);

      files.push({
        name: fname,
        compMethod,
        compSize,
        dataStart: localHeader.dataStart,
        flags,
        localHeaderOffset,
      });

      pos = fnameStart + fnameLen + extraLen + commentLen;
    }

    console.log('[parseZip] Completed, found', files.length, 'files');
    return { files, rawArrayBuffer: arrayBuffer };
  }

  function parseLocalFileHeader(view, arrayBuffer, offset) {
    if (offset + 30 > arrayBuffer.byteLength) {
      throw new Error('Local file header outside buffer bounds.');
    }
    if (view.getUint32(offset, true) !== 0x04034b50) {
      throw new Error(`Invalid local file header signature at offset ${offset}`);
    }
    const fnameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const dataStart = offset + 30 + fnameLen + extraLen;
    console.log('[parseLocalFileHeader] Parsed header at offset:', offset, 'dataStart:', dataStart);
    return { dataStart };
  }

  function findEndOfCentralDirectory(view) {
    const len = view.byteLength;
    const maxComment = 0xffff;
    const start = Math.max(0, len - 22 - maxComment);
    for (let i = len - 22; i >= start; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        console.log('[findEndOfCentralDirectory] Found EOCD at offset:', i);
        return i;
      }
    }
    console.log('[findEndOfCentralDirectory] EOCD not found');
    return -1;
  }

  async function getFileData(ab, entry) {
    console.log('[getFileData] Reading entry:', entry.name, 'compMethod:', entry.compMethod, 'compSize:', entry.compSize);
    const arr = new Uint8Array(ab, entry.dataStart, entry.compSize);
    if (entry.compMethod === 0) {
      console.log('[getFileData] Returning uncompressed data');
      return arr;
    }
    if (entry.compMethod === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('DecompressionStream not available in this browser.');
      }
      try {
        console.log('[getFileData] Attempting deflate-raw decompression');
        const ds = new DecompressionStream('deflate-raw');
        const rs = new Response(new Blob([arr]).stream().pipeThrough(ds));
        const result = new Uint8Array(await rs.arrayBuffer());
        console.log('[getFileData] deflate-raw decompression successful, result size:', result.length);
        return result;
      } catch (err) {
        console.log('[getFileData] deflate-raw failed, trying deflate:', err);
        const ds = new DecompressionStream('deflate');
        const rs = new Response(new Blob([arr]).stream().pipeThrough(ds));
        const result = new Uint8Array(await rs.arrayBuffer());
        console.log('[getFileData] deflate decompression successful, result size:', result.length);
        return result;
      }
    }
    throw new Error(`Unsupported compression method: ${entry.compMethod}`);
  }

  function findZipEntry(zip, name) {
    const found = zip.files.find((f) => f.name === name) || null;
    console.log('[findZipEntry] Looking for:', name, 'found:', !!found);
    return found;
  }

  function decodeText(uint8) {
    const result = textDecoder.decode(uint8);
    console.log('[decodeText] Decoded', uint8.length, 'bytes to string of length', result.length);
    return result;
  }

  function encodeText(str) {
    const result = new TextEncoder().encode(str);
    console.log('[encodeText] Encoded string of length', str.length, 'to', result.length, 'bytes');
    return result;
  }

  async function inflateXml(zip, entryName) {
    console.log('[inflateXml] Inflating entry:', entryName);
    const entry = findZipEntry(zip, entryName);
    if (!entry) throw new Error(`Missing ZIP entry: ${entryName}`);
    const bytes = await getFileData(zip.rawArrayBuffer, entry);
    const result = decodeText(bytes);
    console.log('[inflateXml] Completed, result length:', result.length);
    return result;
  }

  window.DocxUtils = {
    humanBytes,
    setProgress,
    resetProgress,
    showProgress,
    parseZip,
    getFileData,
    findZipEntry,
    decodeText,
    encodeText,
    inflateXml,
  };
})();
