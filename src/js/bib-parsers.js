/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: Multi-Format Bibliographic Parsers (Excel .xlsx / CSV / RIS / BibTeX / JSON & Zotero CSL-JSON)
 * UMD compatible (browser file:// & Node.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./xlsx-reader.js'));
  } else {
    root.PRT = root.PRT || {};
    root.PRT.BibParsers = factory(root.PRT.XlsxReader);
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (XlsxReader) {
  'use strict';

  function makeId(prefix, idx, seedText) {
    let hash = 2166136261;
    const seed = prefix + '|' + idx + '|' + (seedText || '');
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return prefix + '_' + (hash >>> 0).toString(36);
  }

  function cleanList(raw) {
    if (!raw) return [];
    const arr = Array.isArray(raw) ? raw : String(raw).split(/[;,|]/);
    const out = [];
    const seen = new Set();
    arr.forEach(function (v) {
      const s = String(v || '').trim();
      if (s && !seen.has(s.toLowerCase())) {
        seen.add(s.toLowerCase());
        out.push(s);
      }
    });
    return out;
  }

  function parseYear(raw) {
    if (!raw) return null;
    const m = String(raw).match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
    return m ? parseInt(m[1], 10) : null;
  }

  function normalizeDoi(raw) {
    if (!raw) return '';
    return String(raw)
      .trim()
      .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
      .replace(/^doi:\s*/i, '')
      .trim()
      .toLowerCase();
  }

  function normalizePaper(raw, fallbackFormat, sourceName, rowNum) {
    const title = String(raw.title || '').trim();
    const authors = Array.isArray(raw.authors)
      ? raw.authors.map(function (a) { return String(a || '').trim(); }).filter(Boolean)
      : String(raw.authors || raw.author || '')
          .split(/\s+and\s+|[;]/i)
          .map(function (a) { return a.trim(); })
          .filter(Boolean);

    const year = parseYear(raw.year);
    const id = raw.id ? String(raw.id).trim() : makeId(fallbackFormat, rowNum, title + '|' + (authors[0] || '') + '|' + (year || ''));

    return {
      id: id,
      type: raw.type || 'article-journal',
      title: title,
      authors: authors,
      year: year,
      journal: String(raw.journal || raw.containerTitle || '').trim(),
      volume: String(raw.volume || '').trim(),
      issue: String(raw.issue || '').trim(),
      pages: String(raw.pages || '').trim(),
      doi: normalizeDoi(raw.doi || ''),
      url: String(raw.url || '').trim(),
      topic: String(raw.topic || raw.subject || '미분류').trim() || '미분류',
      region: String(raw.region || '미상').trim() || '미상',
      period: String(raw.period || '').trim(),
      siteNames: cleanList(raw.siteNames || raw.sites || raw.site || ''),
      keywords: cleanList(raw.keywords || raw.tags || ''),
      abstract: String(raw.abstract || '').trim(),
      synthesis: {
        claims: String((raw.synthesis && raw.synthesis.claims) || raw.claims || '').trim(),
        evidence: String((raw.synthesis && raw.synthesis.evidence) || raw.evidence || '').trim(),
        methods: String((raw.synthesis && raw.synthesis.methods) || raw.methods || '').trim(),
        limitations: String((raw.synthesis && raw.synthesis.limitations) || raw.limitations || '').trim()
      },
      provenance: raw.provenance || {
        sourceFormat: fallbackFormat,
        sourceName: sourceName || ('import.' + fallbackFormat),
        importedRow: rowNum
      }
    };
  }

  /**
   * RFC 4180 CSV parser (delegates to window.Papa if user optionally loaded PapaParse).
   */
  function parseCsvRows(csvText) {
    const text = String(csvText || '').replace(/^\uFEFF/, '');
    if (typeof globalThis !== 'undefined' && globalThis.Papa && globalThis.Papa.parse) {
      return globalThis.Papa.parse(text, { skipEmptyLines: true }).data;
    }

    const rows = [];
    let row = [];
    let field = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      const next = text[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          field += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          field += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === ',') {
          row.push(field);
          field = '';
        } else if (ch === '\r' && next === '\n') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
          i += 1;
        } else if (ch === '\n' || ch === '\r') {
          row.push(field);
          rows.push(row);
          row = [];
          field = '';
        } else {
          field += ch;
        }
      }
    }
    if (field.length > 0 || row.length > 0) {
      row.push(field);
      rows.push(row);
    }
    return rows.filter(function (r) {
      return r.some(function (c) { return String(c || '').trim() !== ''; });
    });
  }

  function mapTabularRowsToPapers(rows, formatName, sourceName) {
    const papers = [];
    const warnings = [];
    if (!rows || rows.length < 2) {
      warnings.push('표 형식 데이터에 헤더와 본문 행이 충분하지 않습니다.');
      return { format: formatName, papers: papers, warnings: warnings };
    }

    const headers = rows[0].map(function (h) {
      return String(h || '').trim().toLowerCase().replace(/\s+/g, '');
    });

    function findCol(aliases) {
      for (let i = 0; i < aliases.length; i++) {
        const idx = headers.indexOf(aliases[i]);
        if (idx !== -1) return idx;
      }
      return -1;
    }

    const cols = {
      id: findCol(['id', 'paper_id', 'citekey', '번호']),
      title: findCol(['title', '제목', '논문제목', '논문명']),
      authors: findCol(['authors', 'author', '저자', '필자']),
      year: findCol(['year', '연도', '출판연도', '발행연도', 'publicationyear']),
      journal: findCol(['journal', '학술지', '저널', 'publicationtitle', 'container-title', '출처']),
      volume: findCol(['volume', '권']),
      issue: findCol(['issue', 'number', '호']),
      pages: findCol(['pages', '쪽', '페이지']),
      doi: findCol(['doi']),
      url: findCol(['url', 'link']),
      topic: findCol(['topic', 'subject', '주제', '분야', '분류']),
      region: findCol(['region', '지역', '권역']),
      period: findCol(['period', '시대', '편년']),
      sites: findCol(['sitenames', 'sites', 'site', '유적명', '유적']),
      keywords: findCol(['keywords', 'tags', '키워드', '태그', 'manualtags']),
      abstract: findCol(['abstract', 'abstractnote', '초록', '요약']),
      claims: findCol(['claims', '핵심주장', '주장']),
      evidence: findCol(['evidence', '근거']),
      methods: findCol(['methods', '연구방법', '방법론']),
      limitations: findCol(['limitations', '한계', '비평'])
    };

    if (cols.title === -1) {
      warnings.push('제목(title/제목) 컬럼을 찾을 수 없습니다.');
      return { format: formatName, papers: papers, warnings: warnings };
    }

    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const get = function (idx) { return idx !== -1 && cells[idx] !== undefined ? String(cells[idx]).trim() : ''; };
      const title = get(cols.title);
      if (!title) {
        warnings.push('Row ' + (r + 1) + ': 제목이 비어 있어 건너뛰었습니다.');
        continue;
      }
      papers.push(
        normalizePaper(
          {
            id: get(cols.id),
            title: title,
            authors: get(cols.authors),
            year: get(cols.year),
            journal: get(cols.journal),
            volume: get(cols.volume),
            issue: get(cols.issue),
            pages: get(cols.pages),
            doi: get(cols.doi),
            url: get(cols.url),
            topic: get(cols.topic),
            region: get(cols.region),
            period: get(cols.period),
            siteNames: get(cols.sites),
            keywords: get(cols.keywords),
            abstract: get(cols.abstract),
            claims: get(cols.claims),
            evidence: get(cols.evidence),
            methods: get(cols.methods),
            limitations: get(cols.limitations)
          },
          formatName,
          sourceName,
          r + 1
        )
      );
    }

    return { format: formatName, papers: papers, warnings: warnings };
  }

  function parseCsv(csvText, sourceName) {
    return mapTabularRowsToPapers(parseCsvRows(csvText), 'csv', sourceName || 'research.csv');
  }

  async function parseXlsx(arrayBuffer, sourceName) {
    const rows = await XlsxReader.readXlsxRows(arrayBuffer);
    return mapTabularRowsToPapers(rows, 'xlsx', sourceName || 'research.xlsx');
  }

  /**
   * Parse RIS format (Zotero / EndNote / RISS / DBpia standard).
   */
  function parseRis(risText, sourceName) {
    const lines = String(risText || '').replace(/^\uFEFF/, '').split(/\r?\n/);
    const papers = [];
    const warnings = [];
    let current = null;
    let recNum = 0;

    function flush() {
      if (!current) return;
      if (!current.title) {
        warnings.push('RIS 레코드 #' + recNum + ': 제목(TI/T1)이 없어 건너뛰었습니다.');
      } else {
        if (current.sp && current.ep) current.pages = current.sp + '-' + current.ep;
        else if (current.sp) current.pages = current.sp;
        papers.push(normalizePaper(current, 'ris', sourceName || 'research.ris', recNum));
      }
      current = null;
    }

    lines.forEach(function (line) {
      const m = /^([A-Z0-9]{2})\s{1,2}-\s?(.*)$/.exec(line);
      if (!m) return;
      const tag = m[1];
      const val = m[2].trim();

      if (tag === 'TY') {
        flush();
        recNum += 1;
        current = {
          type: val === 'BOOK' ? 'book' : (val === 'CHAP' ? 'chapter' : 'article-journal'),
          authors: [],
          keywords: [],
          siteNames: []
        };
        return;
      }
      if (!current) return;
      if (tag === 'ER') {
        flush();
        return;
      }

      if (tag === 'TI' || tag === 'T1') current.title = val;
      else if (tag === 'AU' || tag === 'A1') current.authors.push(val);
      else if (tag === 'PY' || tag === 'Y1' || tag === 'DA') current.year = current.year || val;
      else if (tag === 'T2' || tag === 'JO' || tag === 'JF') current.journal = current.journal || val;
      else if (tag === 'VL') current.volume = val;
      else if (tag === 'IS') current.issue = val;
      else if (tag === 'SP') current.sp = val;
      else if (tag === 'EP') current.ep = val;
      else if (tag === 'DO') current.doi = val;
      else if (tag === 'UR') current.url = val;
      else if (tag === 'KW') current.keywords.push(val);
      else if (tag === 'AB' || tag === 'N2') current.abstract = current.abstract ? current.abstract + ' ' + val : val;
      else if (tag === 'N1') {
        // Parse optional structured note lines like "Topic: ... | Region: ... | Period: ..."
        const topicM = /Topic:\s*([^|;]+)/i.exec(val);
        const regionM = /Region:\s*([^|;]+)/i.exec(val);
        const periodM = /Period:\s*([^|;]+)/i.exec(val);
        const siteM = /Site:\s*([^|;]+)/i.exec(val);
        if (topicM) current.topic = topicM[1].trim();
        if (regionM) current.region = regionM[1].trim();
        if (periodM) current.period = periodM[1].trim();
        if (siteM) current.siteNames.push(siteM[1].trim());
      }
    });
    flush();

    return { format: 'ris', papers: papers, warnings: warnings };
  }

  /**
   * Parse BibTeX format (@article, @book, @incollection, @inproceedings, @phdthesis, etc.).
   */
  function parseBibtex(bibText, sourceName) {
    const text = String(bibText || '').replace(/^\uFEFF/, '');
    const papers = [];
    const warnings = [];
    const entryStart = /@([a-zA-Z]+)\s*\{\s*([^,\s]+)\s*,/g;
    let match;
    let recNum = 0;

    while ((match = entryStart.exec(text)) !== null) {
      const entryType = match[1].toLowerCase();
      if (entryType === 'comment' || entryType === 'preamble' || entryType === 'string') continue;
      const citeKey = match[2].trim();

      // Extract balanced braces body
      let depth = 1;
      let pos = entryStart.lastIndex;
      while (pos < text.length && depth > 0) {
        if (text[pos] === '{') depth += 1;
        else if (text[pos] === '}') depth -= 1;
        pos += 1;
      }
      const body = text.slice(entryStart.lastIndex, pos - 1);
      entryStart.lastIndex = pos;

      const fields = parseBibtexFields(body);
      recNum += 1;
      if (!fields.title) {
        warnings.push('BibTeX 항목 ' + citeKey + ': title 필드가 없어 건너뛰었습니다.');
        continue;
      }

      papers.push(
        normalizePaper(
          {
            id: 'bib_' + citeKey,
            type: entryType === 'book' ? 'book' : (entryType === 'incollection' ? 'chapter' : 'article-journal'),
            title: fields.title,
            authors: fields.author || '',
            year: fields.year || '',
            journal: fields.journal || fields.booktitle || fields.publisher || '',
            volume: fields.volume || '',
            issue: fields.number || '',
            pages: (fields.pages || '').replace(/--/g, '-'),
            doi: fields.doi || '',
            url: fields.url || '',
            topic: fields.topic || fields.subject || '',
            region: fields.region || '',
            period: fields.period || '',
            siteNames: fields.site || fields.sites || '',
            keywords: fields.keywords || '',
            abstract: fields.abstract || '',
            claims: fields.claims || '',
            evidence: fields.evidence || '',
            methods: fields.methods || '',
            limitations: fields.limitations || ''
          },
          'bibtex',
          sourceName || 'research.bib',
          recNum
        )
      );
    }

    return { format: 'bibtex', papers: papers, warnings: warnings };
  }

  function parseBibtexFields(body) {
    const fields = {};
    let i = 0;
    const len = body.length;

    while (i < len) {
      while (i < len && /[\s,]/.test(body[i])) i += 1;
      const keyStart = i;
      while (i < len && /[a-zA-Z0-9_-]/.test(body[i])) i += 1;
      const key = body.slice(keyStart, i).toLowerCase();
      if (!key) break;

      while (i < len && /\s/.test(body[i])) i += 1;
      if (body[i] !== '=') break;
      i += 1;
      while (i < len && /\s/.test(body[i])) i += 1;

      let value = '';
      if (body[i] === '{') {
        let depth = 1;
        i += 1;
        const valStart = i;
        while (i < len && depth > 0) {
          if (body[i] === '{') depth += 1;
          else if (body[i] === '}') depth -= 1;
          i += 1;
        }
        value = body.slice(valStart, i - 1);
      } else if (body[i] === '"') {
        i += 1;
        const valStart = i;
        while (i < len && !(body[i] === '"' && body[i - 1] !== '\\')) i += 1;
        value = body.slice(valStart, i);
        i += 1;
      } else {
        const valStart = i;
        while (i < len && body[i] !== ',' && body[i] !== '\n') i += 1;
        value = body.slice(valStart, i);
      }

      fields[key] = value.replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
    }
    return fields;
  }

  /**
   * Parse JSON:
   * 1. Personal Research Toolkit / Personal AI OS (`schema: "personal-ai-os.research.v1"`)
   * 2. Zotero CSL-JSON array (`[{ id, type, title, author: [{family, given}], issued: {"date-parts": [[2025]]} }]`)
   * 3. Generic papers array
   */
  function parseJson(jsonText, sourceName) {
    const papers = [];
    const warnings = [];
    let sites = [];
    let citations = [];
    let data;

    try {
      data = typeof jsonText === 'string' ? JSON.parse(jsonText) : jsonText;
    } catch (e) {
      warnings.push('JSON 파싱 오류: ' + e.message);
      return { format: 'json', papers: papers, sites: sites, citations: citations, warnings: warnings };
    }

    let rawList = [];
    let detectedFormat = 'json';

    if (data && typeof data === 'object' && data.schema === 'personal-ai-os.research.v1') {
      detectedFormat = 'personal-ai-os-research-json';
      rawList = Array.isArray(data.papers) ? data.papers : [];
      sites = Array.isArray(data.sites) ? data.sites : [];
      citations = Array.isArray(data.citations) ? data.citations : [];
    } else if (Array.isArray(data)) {
      rawList = data;
      if (data.length && (data[0]['container-title'] || data[0].issued || (Array.isArray(data[0].author) && typeof data[0].author[0] === 'object'))) {
        detectedFormat = 'zotero-csl-json';
      }
    } else if (data && Array.isArray(data.papers)) {
      rawList = data.papers;
    } else if (data && Array.isArray(data.items)) {
      rawList = data.items;
    } else {
      warnings.push('지원되는 연구자료 JSON 구조를 찾을 수 없습니다.');
      return { format: 'json', papers: papers, sites: sites, citations: citations, warnings: warnings };
    }

    rawList.forEach(function (entry, idx) {
      if (!entry || typeof entry !== 'object') return;
      // Handle CSL-JSON author objects [{family, given}] or literal
      let authors = entry.authors;
      if (!authors && Array.isArray(entry.author)) {
        authors = entry.author.map(function (a) {
          if (typeof a === 'string') return a;
          if (a.literal) return a.literal;
          return [a.family, a.given].filter(Boolean).join(', ');
        });
      }
      const year =
        entry.year ||
        (entry.issued && entry.issued['date-parts'] && entry.issued['date-parts'][0] && entry.issued['date-parts'][0][0]) ||
        '';

      const mapped = Object.assign({}, entry, {
        authors: authors || entry.author || [],
        year: year,
        journal: entry.journal || entry['container-title'] || '',
        pages: entry.pages || entry.page || '',
        doi: entry.doi || entry.DOI || '',
        url: entry.url || entry.URL || ''
      });

      if (!mapped.title) {
        warnings.push('JSON 항목 #' + (idx + 1) + ': 제목이 없어 건너뛰었습니다.');
        return;
      }
      papers.push(normalizePaper(mapped, detectedFormat, sourceName || 'research.json', idx + 1));
    });

    return {
      format: detectedFormat,
      papers: papers,
      sites: sites,
      citations: citations,
      warnings: warnings
    };
  }

  return {
    parseCsv: parseCsv,
    parseXlsx: parseXlsx,
    parseRis: parseRis,
    parseBibtex: parseBibtex,
    parseJson: parseJson,
    normalizePaper: normalizePaper,
    normalizeDoi: normalizeDoi
  };
});
