/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: Zero-Dependency OOXML (.xlsx) Reader with Optional SheetJS Adapter
 * - If user optionally drops SheetJS (window.XLSX) into vendor/, delegates to it.
 * - Otherwise parses standard .xlsx (ZIP + deflate-raw + sharedStrings + sheet1.xml)
 *   natively using Browser DecompressionStream or Node.js built-in zlib.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PRT = root.PRT || {};
    root.PRT.XlsxReader = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function decodeXmlEntities(str) {
    if (!str) return '';
    return String(str)
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, hex) {
        return String.fromCodePoint(parseInt(hex, 16));
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        return String.fromCodePoint(parseInt(dec, 10));
      });
  }

  function colLettersToIndex(letters) {
    let col = 0;
    for (let i = 0; i < letters.length; i++) {
      col = col * 26 + (letters.charCodeAt(i) - 64);
    }
    return col - 1;
  }

  async function inflateRawBytes(uint8) {
    // Node.js environment
    if (typeof process !== 'undefined' && process.versions && process.versions.node) {
      const zlib = require('zlib');
      return new Uint8Array(zlib.inflateRawSync(Buffer.from(uint8)));
    }
    // Modern Browser DecompressionStream API
    if (typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(uint8);
      writer.close();
      const reader = ds.readable.getReader();
      const chunks = [];
      let total = 0;
      while (true) {
        const res = await reader.read();
        if (res.done) break;
        chunks.push(res.value);
        total += res.value.length;
      }
      const out = new Uint8Array(total);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        out.set(chunks[i], offset);
        offset += chunks[i].length;
      }
      return out;
    }
    throw new Error('이 브라우저는 DecompressionStream을 지원하지 않습니다. 최신 브라우저를 사용하거나 vendor/xlsx.full.min.js를 추가해 주세요.');
  }

  /**
   * Minimal ZIP reader using End of Central Directory (EOCD) + Central Directory headers.
   */
  async function unzipEntries(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Find EOCD signature 0x06054b50 from the end
    let eocdOffset = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minPos; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('유효한 XLSX(ZIP) 파일이 아닙니다.');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);
    const decoder = new TextDecoder('utf-8');
    const files = {};

    let ptr = cdOffset;
    for (let i = 0; i < totalEntries; i++) {
      if (view.getUint32(ptr, true) !== 0x02014b50) break;
      const compressionMethod = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localHeaderOffset = view.getUint32(ptr + 42, true);

      const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (
        name === 'xl/sharedStrings.xml' ||
        name === 'xl/worksheets/sheet1.xml' ||
        /^xl\/worksheets\/sheet\d+\.xml$/.test(name)
      ) {
        const lhNameLen = view.getUint16(localHeaderOffset + 26, true);
        const lhExtraLen = view.getUint16(localHeaderOffset + 28, true);
        const dataStart = localHeaderOffset + 30 + lhNameLen + lhExtraLen;
        const compressed = bytes.subarray(dataStart, dataStart + compSize);

        let raw;
        if (compressionMethod === 0) {
          raw = compressed;
        } else if (compressionMethod === 8) {
          raw = await inflateRawBytes(compressed);
        } else {
          continue;
        }
        files[name] = decoder.decode(raw);
      }
    }

    return files;
  }

  function parseSharedStrings(xml) {
    if (!xml) return [];
    const strings = [];
    const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/gi;
    let m;
    while ((m = siRegex.exec(xml)) !== null) {
      const inner = m[1];
      const parts = [];
      const tRegex = /<t\b[^>]*>([\s\S]*?)<\/t>/gi;
      let tm;
      while ((tm = tRegex.exec(inner)) !== null) {
        parts.push(decodeXmlEntities(tm[1]));
      }
      strings.push(parts.join(''));
    }
    return strings;
  }

  function parseSheetXml(xml, sharedStrings) {
    const rows = [];
    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/gi;
    let rm;

    while ((rm = rowRegex.exec(xml)) !== null) {
      const rowXml = rm[1];
      const rowArr = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/gi;
      let cm;

      while ((cm = cellRegex.exec(rowXml)) !== null) {
        const attrs = cm[1];
        const body = cm[2];
        const refMatch = /\br="([A-Z]+)\d+"/i.exec(attrs);
        const typeMatch = /\bt="([^"]+)"/i.exec(attrs);
        const cellType = typeMatch ? typeMatch[1] : '';
        const colIdx = refMatch ? colLettersToIndex(refMatch[1].toUpperCase()) : rowArr.length;

        let val = '';
        if (cellType === 'inlineStr') {
          const isMatch = /<t\b[^>]*>([\s\S]*?)<\/t>/i.exec(body);
          val = isMatch ? decodeXmlEntities(isMatch[1]) : '';
        } else {
          const vMatch = /<v\b[^>]*>([\s\S]*?)<\/v>/i.exec(body);
          const rawVal = vMatch ? decodeXmlEntities(vMatch[1]) : '';
          if (cellType === 's') {
            const idx = parseInt(rawVal, 10);
            val = !isNaN(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
          } else if (cellType === 'b') {
            val = rawVal === '1' ? 'true' : 'false';
          } else {
            val = rawVal;
          }
        }

        while (rowArr.length < colIdx) rowArr.push('');
        rowArr[colIdx] = val;
      }

      if (rowArr.some(function (cell) { return String(cell || '').trim() !== ''; })) {
        rows.push(rowArr);
      }
    }

    return rows;
  }

  /**
   * Read first worksheet of an .xlsx ArrayBuffer/Uint8Array into a 2D array of strings.
   */
  async function readXlsxRows(arrayBuffer) {
    // Optional drop-in SheetJS adapter if available in browser global
    if (typeof globalThis !== 'undefined' && globalThis.XLSX && globalThis.XLSX.read) {
      const wb = globalThis.XLSX.read(arrayBuffer, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      return globalThis.XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
    }

    const entries = await unzipEntries(arrayBuffer);
    const sheetKey = entries['xl/worksheets/sheet1.xml']
      ? 'xl/worksheets/sheet1.xml'
      : Object.keys(entries).find(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(k); });

    if (!sheetKey) {
      throw new Error('XLSX 파일에서 워크시트(sheet1.xml)를 찾을 수 없습니다.');
    }

    const sharedStrings = parseSharedStrings(entries['xl/sharedStrings.xml'] || '');
    return parseSheetXml(entries[sheetKey], sharedStrings);
  }

  return {
    readXlsxRows: readXlsxRows
  };
});
