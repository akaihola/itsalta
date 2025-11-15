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
    await new Promise((res) => setTimeout(res, 120));
  }

  function resetProgress(progressWrapper, barEl) {
    if (progressWrapper) progressWrapper.style.display = 'none';
    if (barEl) barEl.style.width = '0%';
  }

  function showProgress(progressWrapper) {
    if (progressWrapper) progressWrapper.style.display = 'block';
  }

  function parseZip(arrayBuffer) {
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
    return { dataStart: offset + 30 + fnameLen + extraLen };
  }

  function findEndOfCentralDirectory(view) {
    const len = view.byteLength;
    const maxComment = 0xffff;
    const start = Math.max(0, len - 22 - maxComment);
    for (let i = len - 22; i >= start; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        return i;
      }
    }
    return -1;
  }

  async function getFileData(ab, entry) {
    const arr = new Uint8Array(ab, entry.dataStart, entry.compSize);
    if (entry.compMethod === 0) {
      return arr;
    }
    if (entry.compMethod === 8) {
      if (typeof DecompressionStream !== 'function') {
        throw new Error('DecompressionStream not available in this browser.');
      }
      try {
        const ds = new DecompressionStream('deflate-raw');
        const rs = new Response(new Blob([arr]).stream().pipeThrough(ds));
        return new Uint8Array(await rs.arrayBuffer());
      } catch (err) {
        const ds = new DecompressionStream('deflate');
        const rs = new Response(new Blob([arr]).stream().pipeThrough(ds));
        return new Uint8Array(await rs.arrayBuffer());
      }
    }
    throw new Error(`Unsupported compression method: ${entry.compMethod}`);
  }

  function findZipEntry(zip, name) {
    return zip.files.find((f) => f.name === name) || null;
  }

  function decodeText(uint8) {
    return textDecoder.decode(uint8);
  }

  function encodeText(str) {
    return new TextEncoder().encode(str);
  }

  async function inflateXml(zip, entryName) {
    const entry = findZipEntry(zip, entryName);
    if (!entry) throw new Error(`Missing ZIP entry: ${entryName}`);
    const bytes = await getFileData(zip.rawArrayBuffer, entry);
    return decodeText(bytes);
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
