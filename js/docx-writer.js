(function (global) {
  'use strict';

  const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const textEncoder = new TextEncoder();
  const textDecoder = new TextDecoder('utf-8');
  const emptyUint8 = new Uint8Array(0);
  const crcTable = buildCrcTable();

  function buildCrcTable() {
    const table = new Uint32Array(256);
    for (let i = 0; i < 256; i++) {
      let c = i;
      for (let j = 0; j < 8; j++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[i] = c >>> 0;
    }
    return table;
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      const byte = bytes[i];
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function toUint8(data) {
    if (data == null) return emptyUint8;
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      throw new Error('Blob inputs are not supported here. Convert the Blob to an ArrayBuffer first.');
    }
    if (typeof data === 'string') return textEncoder.encode(data);
    throw new Error('Unsupported payload type for ZIP entry.');
  }

  function cloneBytes(arrayBuffer, start, length) {
    if (!length) return emptyUint8;
    return new Uint8Array(arrayBuffer.slice(start, start + length));
  }

  function concatUint8(parts) {
    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
    }
    return out;
  }

  function ensureDate(input) {
    if (input instanceof Date) return input;
    if (typeof input === 'number' || typeof input === 'string') {
      const d = new Date(input);
      if (!isNaN(d.getTime())) return d;
    }
    return new Date();
  }

  function encodeDosDateTime(dateInput) {
    const date = ensureDate(dateInput);
    let year = date.getFullYear();
    if (year < 1980) year = 1980;
    const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
    const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
    return { date: dosDate & 0xffff, time: dosTime & 0xffff };
  }

  function findEndOfCentralDirectory(view) {
    const len = view.byteLength;
    const maxComment = 0xffff;
    const start = Math.max(0, len - (22 + maxComment));
    for (let i = len - 22; i >= start; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        return i;
      }
    }
    return -1;
  }

  function parseZipEntries(arrayBuffer) {
    const view = new DataView(arrayBuffer);
    const eocdOffset = findEndOfCentralDirectory(view);
    if (eocdOffset < 0) throw new Error('Unable to locate End of Central Directory.');
    const centralSize = view.getUint32(eocdOffset + 12, true);
    const centralOffset = view.getUint32(eocdOffset + 16, true);
    const commentLength = view.getUint16(eocdOffset + 20, true);
    const commentBytes = cloneBytes(arrayBuffer, eocdOffset + 22, commentLength);

    const entries = [];
    let pos = centralOffset;
    const end = centralOffset + centralSize;
    while (pos + 46 <= end) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;

      const versionMade = view.getUint16(pos + 4, true);
      const versionNeeded = view.getUint16(pos + 6, true);
      const flags = view.getUint16(pos + 8, true);
      const compMethod = view.getUint16(pos + 10, true);
      const modTime = view.getUint16(pos + 12, true);
      const modDate = view.getUint16(pos + 14, true);
      const crc = view.getUint32(pos + 16, true);
      const compSize = view.getUint32(pos + 20, true);
      const uncompSize = view.getUint32(pos + 24, true);
      const nameLen = view.getUint16(pos + 28, true);
      const extraLen = view.getUint16(pos + 30, true);
      const commentLen = view.getUint16(pos + 32, true);
      const diskStart = view.getUint16(pos + 34, true);
      const internalAttrs = view.getUint16(pos + 36, true);
      const externalAttrs = view.getUint32(pos + 38, true);
      const localHeaderOffset = view.getUint32(pos + 42, true);

      const nameBytes = cloneBytes(arrayBuffer, pos + 46, nameLen);
      const name = textDecoder.decode(nameBytes);
      const centralExtra = cloneBytes(arrayBuffer, pos + 46 + nameLen, extraLen);
      const comment = cloneBytes(arrayBuffer, pos + 46 + nameLen + extraLen, commentLen);

      const localHeaderSignature = view.getUint32(localHeaderOffset, true);
      if (localHeaderSignature !== 0x04034b50) {
        throw new Error(`Invalid local header signature for entry ${name}`);
      }
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const localExtra = cloneBytes(arrayBuffer, localHeaderOffset + 30 + localNameLen, localExtraLen);
      const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;

      entries.push({
        name,
        nameBytes,
        compMethod,
        compSize,
        uncompSize,
        crc32: crc,
        flags,
        modTime,
        modDate,
        versionMade,
        versionNeeded,
        internalAttrs,
        externalAttrs,
        localHeaderOffset,
        dataStart,
        localExtra,
        centralExtra,
        commentBytes: comment,
        diskStart,
      });

      pos += 46 + nameLen + extraLen + commentLen;
    }

    console.log('[parseZipEntries] Completed, found', entries.length, 'entries');
    return { entries, commentBytes };
  }

  function stripDataDescriptorFlag(flags) {
    return flags & ~0x0008;
  }

  async function compressionStream(deflateMode, data) {
    console.log('[compressionStream] Starting with deflateMode:', deflateMode, 'data size:', data.length);
    if (typeof CompressionStream !== 'function') {
      throw new Error('CompressionStream API is required to rebuild DOCX archives.');
    }
    console.log('[compressionStream] CompressionStream API available');
    const stream = new CompressionStream(deflateMode);
    console.log('[compressionStream] CompressionStream created');

    // Create a readable stream from the data
    const dataStream = new ReadableStream({
      start(controller) {
        controller.enqueue(data);
        controller.close();
      }
    });

    console.log('[compressionStream] Data stream created');

    // Pipe the data through the compression stream
    const compressedStream = dataStream.pipeThrough(stream);
    console.log('[compressionStream] Stream piped');

    // Read all chunks from the compressed stream
    const reader = compressedStream.getReader();
    console.log('[compressionStream] Reader obtained');
    const chunks = [];
    let total = 0;
    let readCount = 0;

    while (true) {
      console.log('[compressionStream] Reader loop iteration', readCount);
      const { done, value } = await reader.read();
      console.log('[compressionStream] Reader read result - done:', done, 'value:', value?.length);
      if (done) break;
      chunks.push(value);
      total += value.length;
      readCount++;
    }

    console.log('[compressionStream] Read loop completed, total chunks:', chunks.length, 'total size:', total);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    console.log('[compressionStream] Compression completed, output size:', out.length);
    return out;
  }

  async function deflateRaw(data) {
    console.log('[deflateRaw] Starting compression, data size:', data.length);
    try {
      const result = await compressionStream('deflate-raw', data);
      console.log('[deflateRaw] deflate-raw compression successful, result size:', result.length);
      return result;
    } catch (err) {
      console.log('[deflateRaw] deflate-raw failed, trying deflate:', err);
      const result = await compressionStream('deflate', data);
      console.log('[deflateRaw] deflate compression successful, result size:', result.length);
      return result;
    }
  }

  function normalizeOverrideSpec(override) {
    const isDirect =
      typeof override === 'string' ||
      override instanceof ArrayBuffer ||
      override instanceof Uint8Array ||
      ArrayBuffer.isView(override) ||
      (typeof Blob !== 'undefined' && override instanceof Blob);
    if (isDirect) return { data: override };
    return override || {};
  }

  async function resolveOverrideData(spec) {
    if (spec.data instanceof Blob) {
      const buf = await spec.data.arrayBuffer();
      return new Uint8Array(buf);
    }
    if (spec.data != null) return toUint8(spec.data);
    if (spec.text != null) return textEncoder.encode(String(spec.text));
    if (spec.raw != null) return toUint8(spec.raw);
    return emptyUint8;
  }

  async function preparePayload(spec) {
    console.log('[preparePayload] Starting with spec:', spec);
    const rawBytes = await resolveOverrideData(spec);
    console.log('[preparePayload] Resolved rawBytes, length:', rawBytes.length);
    let compression = 8;
    if (spec.compression === 0 || spec.compression === 'store' || spec.store === true || spec.compress === false) {
      compression = 0;
    } else if (spec.compression === 8 || spec.compression === 'deflate') {
      compression = 8;
    } else if (rawBytes.length < (spec.compressThreshold || 32)) {
      compression = 0;
    }

    let compressedBytes = rawBytes;
    if (compression === 8) {
      console.log('[preparePayload] Compressing with deflate...');
      compressedBytes = await deflateRaw(rawBytes);
      console.log('[preparePayload] Compression complete, compressed size:', compressedBytes.length);
    } else {
      console.log('[preparePayload] Using store (no compression)');
    }

    const crc = crc32(rawBytes);
    console.log('[preparePayload] CRC32 calculated:', crc.toString(16));
    return {
      compression,
      compressedSize: compressedBytes.length,
      uncompressedSize: rawBytes.length,
      crc32: crc,
      data: compressedBytes,
    };
  }

  function duplicateEntryDescriptor(descriptor, compressedData) {
    return {
      name: descriptor.name,
      nameBytes: descriptor.nameBytes,
      compression: descriptor.compMethod,
      flags: stripDataDescriptorFlag(descriptor.flags),
      modTime: descriptor.modTime,
      modDate: descriptor.modDate,
      versionNeeded: descriptor.versionNeeded || 20,
      versionMade: descriptor.versionMade || descriptor.versionNeeded || 20,
      crc32: descriptor.crc32,
      compressedSize: descriptor.compSize,
      uncompressedSize: descriptor.uncompSize,
      data: compressedData,
      localExtra: descriptor.localExtra || emptyUint8,
      centralExtra: descriptor.centralExtra || emptyUint8,
      commentBytes: descriptor.commentBytes || emptyUint8,
      internalAttrs: descriptor.internalAttrs || 0,
      externalAttrs: descriptor.externalAttrs || 0,
      diskStart: descriptor.diskStart || 0,
    };
  }

  function createBaseDescriptor(name, options) {
    const { time, date } = encodeDosDateTime(options.timestamp || new Date());
    const nameBytes = textEncoder.encode(name);
    return {
      name,
      nameBytes,
      compression: 8,
      flags: 0x0800, // UTF-8
      modTime: time,
      modDate: date,
      versionNeeded: 20,
      versionMade: 20,
      crc32: 0,
      compressedSize: 0,
      uncompressedSize: 0,
      data: emptyUint8,
      localExtra: emptyUint8,
      centralExtra: emptyUint8,
      commentBytes: emptyUint8,
      internalAttrs: 0,
      externalAttrs: 0,
      diskStart: 0,
    };
  }

  async function applyOverride(descriptor, name, overrideValue, options) {
    console.log('[applyOverride] Starting for:', name, 'descriptor exists:', !!descriptor);
    const spec = normalizeOverrideSpec(overrideValue);
    console.log('[applyOverride] Spec normalized:', spec);
    const payload = await preparePayload(spec);
    console.log('[applyOverride] Payload prepared, compression:', payload.compression, 'sizes:', payload.compressedSize, '/', payload.uncompressedSize);
    const target = descriptor
      ? { ...descriptor, name: descriptor.name, nameBytes: descriptor.nameBytes }
      : createBaseDescriptor(name, options);

    if (!descriptor) {
      target.flags |= 0x0800;
    }
    target.flags = stripDataDescriptorFlag(target.flags);
    target.compression = payload.compression;
    target.compressedSize = payload.compressedSize;
    target.uncompressedSize = payload.uncompressedSize;
    target.crc32 = payload.crc32;
    target.data = payload.data;

    if (spec.comment !== undefined) target.commentBytes = toUint8(spec.comment);
    if (spec.localExtra !== undefined) target.localExtra = toUint8(spec.localExtra);
    if (spec.centralExtra !== undefined) target.centralExtra = toUint8(spec.centralExtra);
    if (spec.flags !== undefined) target.flags = spec.flags;
    if (spec.internalAttrs !== undefined) target.internalAttrs = spec.internalAttrs;
    if (spec.externalAttrs !== undefined) target.externalAttrs = spec.externalAttrs;

    if (spec.date !== undefined || spec.modTime !== undefined || spec.modDate !== undefined) {
      if (spec.date !== undefined) {
        const stamp = encodeDosDateTime(spec.date);
        target.modTime = stamp.time;
        target.modDate = stamp.date;
      } else {
        if (spec.modTime !== undefined) target.modTime = spec.modTime & 0xffff;
        if (spec.modDate !== undefined) target.modDate = spec.modDate & 0xffff;
      }
    }
    console.log('[applyOverride] Completed for:', name);

    return target;
  }

  function buildLocalHeader(entry) {
    const nameBytes = entry.nameBytes || textEncoder.encode(entry.name);
    const extra = entry.localExtra || emptyUint8;
    const header = new Uint8Array(30 + nameBytes.length + extra.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, entry.versionNeeded ?? 20, true);
    view.setUint16(6, entry.flags ?? 0, true);
    view.setUint16(8, entry.compression ?? 0, true);
    view.setUint16(10, entry.modTime ?? 0, true);
    view.setUint16(12, entry.modDate ?? 0, true);
    view.setUint32(14, entry.crc32 >>> 0, true);
    view.setUint32(18, entry.compressedSize >>> 0, true);
    view.setUint32(22, entry.uncompressedSize >>> 0, true);
    view.setUint16(26, nameBytes.length, true);
    view.setUint16(28, extra.length, true);
    header.set(nameBytes, 30);
    header.set(extra, 30 + nameBytes.length);
    return header;
  }

  function buildCentralRecord(entry, offset) {
    const nameBytes = entry.nameBytes || textEncoder.encode(entry.name);
    const extra = entry.centralExtra || emptyUint8;
    const commentBytes = entry.commentBytes || emptyUint8;
    const record = new Uint8Array(46 + nameBytes.length + extra.length + commentBytes.length);
    const view = new DataView(record.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, entry.versionMade ?? entry.versionNeeded ?? 20, true);
    view.setUint16(6, entry.versionNeeded ?? 20, true);
    view.setUint16(8, entry.flags ?? 0, true);
    view.setUint16(10, entry.compression ?? 0, true);
    view.setUint16(12, entry.modTime ?? 0, true);
    view.setUint16(14, entry.modDate ?? 0, true);
    view.setUint32(16, entry.crc32 >>> 0, true);
    view.setUint32(20, entry.compressedSize >>> 0, true);
    view.setUint32(24, entry.uncompressedSize >>> 0, true);
    view.setUint16(28, nameBytes.length, true);
    view.setUint16(30, extra.length, true);
    view.setUint16(32, commentBytes.length, true);
    view.setUint16(34, entry.diskStart ?? 0, true);
    view.setUint16(36, entry.internalAttrs ?? 0, true);
    view.setUint32(38, entry.externalAttrs ?? 0, true);
    view.setUint32(42, offset >>> 0, true);
    record.set(nameBytes, 46);
    record.set(extra, 46 + nameBytes.length);
    record.set(commentBytes, 46 + nameBytes.length + extra.length);
    return record;
  }

  function buildEndOfCentralDirectory(fileCount, centralSize, centralOffset, commentBytes) {
    const commentLength = commentBytes ? commentBytes.length : 0;
    const buffer = new Uint8Array(22 + commentLength);
    const view = new DataView(buffer.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(4, 0, true);
    view.setUint16(6, 0, true);
    view.setUint16(8, fileCount, true);
    view.setUint16(10, fileCount, true);
    view.setUint32(12, centralSize >>> 0, true);
    view.setUint32(16, centralOffset >>> 0, true);
    view.setUint16(20, commentLength, true);
    if (commentLength) buffer.set(commentBytes, 22);
    return buffer;
  }

  function buildZipArchive(entries, commentBytes) {
    console.log('[buildZipArchive] Starting with', entries.length, 'entries');
    const fileParts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (i % 10 === 0) {
        console.log('[buildZipArchive] Processing entry', i, '/', entries.length, '-', entry.name);
      }
      const localHeader = buildLocalHeader(entry);
      fileParts.push(localHeader, entry.data);
      centralParts.push({ entry, offset });
      offset += localHeader.length + entry.data.length;
    }

    const centralStart = offset;
    for (const { entry, offset: localOffset } of centralParts) {
      const centralRecord = buildCentralRecord(entry, localOffset);
      fileParts.push(centralRecord);
      offset += centralRecord.length;
    }

    const finalComment = commentBytes || emptyUint8;
    const eocd = buildEndOfCentralDirectory(entries.length, offset - centralStart, centralStart, finalComment);
    fileParts.push(eocd);

    return concatUint8(fileParts);
  }

  function normalizeOverrideMap(overrides) {
    if (overrides instanceof Map) return new Map(overrides);
    if (Array.isArray(overrides)) {
      return new Map(overrides);
    }
    const map = new Map();
    if (overrides && typeof overrides === 'object') {
      for (const key of Object.keys(overrides)) {
        map.set(key, overrides[key]);
      }
    }
    return map;
  }

  async function rebuildDocx(arrayBuffer, overrides = {}, options = {}) {
    console.log('[rebuildDocx] Starting with arrayBuffer size:', arrayBuffer.byteLength);
    if (!(arrayBuffer instanceof ArrayBuffer)) {
      throw new Error('rebuildDocx expects an ArrayBuffer as the first argument.');
    }

    console.log('[rebuildDocx] Calling parseZipEntries...');
    const parsed = parseZipEntries(arrayBuffer);
    console.log('[rebuildDocx] parseZipEntries completed, found', parsed.entries.length, 'entries');

    const overrideMap = normalizeOverrideMap(overrides);
    console.log('[rebuildDocx] Override map has', overrideMap.size, 'entries');
    const entries = [];

    console.log('[rebuildDocx] Processing existing entries...');
    for (let i = 0; i < parsed.entries.length; i++) {
      const descriptor = parsed.entries[i];
      if (i % 10 === 0) {
        console.log('[rebuildDocx] Processing entry', i, '/', parsed.entries.length, '-', descriptor.name);
      }

      const overrideValue = overrideMap.has(descriptor.name) ? overrideMap.get(descriptor.name) : undefined;
      if (overrideMap.has(descriptor.name)) {
        overrideMap.delete(descriptor.name);
      }

      if (overrideValue === null || overrideValue === false) {
        console.log('[rebuildDocx] Skipping entry (null/false override):', descriptor.name);
        continue;
      }

      if (overrideValue !== undefined) {
        console.log('[rebuildDocx] Applying override for:', descriptor.name);
        const updated = await applyOverride(descriptor, descriptor.name, overrideValue, options);
        entries.push(updated);
      } else {
        console.log('[rebuildDocx] Cloning entry:', descriptor.name);
        const compressedData = cloneBytes(arrayBuffer, descriptor.dataStart, descriptor.compSize);
        entries.push(duplicateEntryDescriptor(descriptor, compressedData));
      }
    }

    console.log('[rebuildDocx] Processing new override entries...');
    for (const [name, value] of overrideMap.entries()) {
      if (value === null || value === false) {
        console.log('[rebuildDocx] Skipping new entry (null/false):', name);
        continue;
      }
      console.log('[rebuildDocx] Creating new entry:', name);
      const created = await applyOverride(null, name, value, options);
      entries.push(created);
    }

    const commentBytes = options.comment
      ? toUint8(options.comment)
      : (options.keepOriginalComment !== false ? parsed.commentBytes : emptyUint8);

    console.log('[rebuildDocx] Building ZIP archive with', entries.length, 'entries...');
    const zipBytes = buildZipArchive(entries, commentBytes);
    console.log('[rebuildDocx] ZIP archive built, size:', zipBytes.length);

    console.log('[rebuildDocx] Converting to final output format...');
    if (options.output === 'uint8array') return zipBytes;
    if (options.output === 'arraybuffer') return zipBytes.buffer;
    const blob = new Blob([zipBytes], { type: DOCX_MIME });
    console.log('[rebuildDocx] Returning Blob, size:', blob.size);
    return blob;
  }

  global.DocxWriter = {
    rebuildDocx,
    parseEntries: (buffer) => parseZipEntries(buffer).entries,
    crc32,
    toUint8,
  };
})(typeof window !== 'undefined' ? window : self);
