/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: Search, Citation Graph, Site/Chronology Manager, Literature Matrix,
 *         QGIS (CSV/GeoJSON), Zotero (CSL-JSON/BibTeX/RIS), & Personal AI OS JSON Exporters.
 * UMD compatible (browser file:// & Node.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PRT = root.PRT || {};
    root.PRT.ResearchEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SCHEMA_VERSION = 'personal-ai-os.research.v1';
  const MODULE_VERSION = '1.0.0';

  const RELATION_LABELS = {
    cites: '인용 (Cites)',
    supports: '지지·보강 (Supports)',
    critiques: '비판·반론 (Critiques)',
    extends: '방법론 확장 (Extends)',
    same_site: '동일 유적·지역 비교 (Same Site)'
  };

  function csvEscape(val) {
    const s = String(val === undefined || val === null ? '' : val);
    if (/[",\r\n]/.test(s)) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  /**
   * Multi-facet bibliography search & filtering.
   */
  function filterPapers(papers, filters) {
    const f = filters || {};
    const q = String(f.query || '').trim().toLowerCase();

    const out = papers.filter(function (p) {
      if (f.topic && f.topic !== 'ALL' && p.topic !== f.topic) return false;
      if (f.region && f.region !== 'ALL' && p.region !== f.region) return false;
      if (f.journal && f.journal !== 'ALL' && p.journal !== f.journal) return false;
      if (f.period && f.period !== 'ALL' && p.period !== f.period) return false;
      if (f.author && f.author !== 'ALL') {
        const hasAuthor = (p.authors || []).some(function (a) {
          return a.toLowerCase().includes(f.author.toLowerCase());
        });
        if (!hasAuthor) return false;
      }
      if (f.yearFrom && (!p.year || p.year < Number(f.yearFrom))) return false;
      if (f.yearTo && (!p.year || p.year > Number(f.yearTo))) return false;
      if (f.duplicateFilter === 'unique_only' && p.isDuplicate) return false;
      if (f.duplicateFilter === 'duplicates_only' && !p.duplicateGroupId) return false;

      if (q) {
        const hay = [
          p.title,
          (p.authors || []).join(' '),
          p.year,
          p.journal,
          p.topic,
          p.region,
          p.period,
          (p.siteNames || []).join(' '),
          (p.keywords || []).join(' '),
          p.doi,
          p.abstract,
          p.synthesis ? p.synthesis.claims : '',
          p.synthesis ? p.synthesis.evidence : '',
          p.synthesis ? p.synthesis.methods : '',
          p.synthesis ? p.synthesis.limitations : ''
        ].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sortBy = f.sortBy || 'year_desc';
    out.sort(function (a, b) {
      if (sortBy === 'year_asc') return (a.year || 9999) - (b.year || 9999);
      if (sortBy === 'title') return String(a.title || '').localeCompare(String(b.title || ''), 'ko');
      if (sortBy === 'author') return String((a.authors && a.authors[0]) || '').localeCompare(String((b.authors && b.authors[0]) || ''), 'ko');
      return (b.year || 0) - (a.year || 0) || String(a.title || '').localeCompare(String(b.title || ''), 'ko');
    });

    return out;
  }

  /**
   * Citation & cross-reference graph analytics.
   */
  function analyzeCitationGraph(papers, citations) {
    const paperMap = new Map();
    papers.forEach(function (p) { paperMap.set(p.id, p); });

    const outgoing = {};
    const incoming = {};

    (citations || []).forEach(function (edge) {
      if (!outgoing[edge.sourceId]) outgoing[edge.sourceId] = [];
      if (!incoming[edge.targetId]) incoming[edge.targetId] = [];
      outgoing[edge.sourceId].push(edge);
      incoming[edge.targetId].push(edge);
    });

    const rankedHubs = papers
      .filter(function (p) { return !p.isDuplicate; })
      .map(function (p) {
        const inCount = (incoming[p.id] || []).length;
        const outCount = (outgoing[p.id] || []).length;
        return {
          id: p.id,
          title: p.title,
          year: p.year,
          authors: p.authors,
          inDegree: inCount,
          outDegree: outCount,
          totalLinks: inCount + outCount
        };
      })
      .sort(function (a, b) { return b.inDegree - a.inDegree || b.totalLinks - a.totalLinks; });

    return {
      edgeCount: (citations || []).length,
      outgoing: outgoing,
      incoming: incoming,
      rankedHubs: rankedHubs,
      resolvedEdges: (citations || []).map(function (e) {
        const src = paperMap.get(e.sourceId);
        const dst = paperMap.get(e.targetId);
        return Object.assign({}, e, {
          sourceTitle: src ? src.title : e.sourceId,
          targetTitle: dst ? dst.title : e.targetId,
          relationLabel: RELATION_LABELS[e.relationType] || e.relationType
        });
      })
    };
  }

  /** Only bundled sample sites are synthetic; user records never are by default. */
  function isSyntheticSite(site) {
    return site.synthetic === true || /^SITE-S\d+$/.test(String(site.siteId || ''));
  }

  /** Split a page range written with a hyphen, en dash, em dash or tilde. */
  function splitPages(pages) {
    const parts = String(pages).split(/\s*[-\u2010-\u2015~\u223C\uFF5E]+\s*/).filter(Boolean);
    return { start: parts[0] || '', end: parts[1] || '' };
  }

  const ERA_BCE = /BCE|BC|기원전|B\.C\./i;
  const ERA_CE = /CE|AD|기원후|서기|A\.D\./i;

  /** Parse one side of a date range into [earliest, latest] years (BCE negative). */
  function parseDateBound(text) {
    const m = /(\d+)\s*(세기|C\b)?/.exec(text.replace(/(\d),(?=\d{3})/g, '$1'));
    if (!m) return null;
    const bce = ERA_BCE.test(text);
    const n = Number(m[1]);
    if (m[2]) return bce ? [-n * 100, -(n - 1) * 100 - 1] : [(n - 1) * 100 + 1, n * 100];
    return bce ? [-n, -n] : [n, n];
  }

  /** True when both ends are readable and the start is later than the end. */
  function isReversedDateRange(range) {
    const text = String(range || '').trim();
    if (!text || /BP/i.test(text)) return false;
    const sides = text.split(/\s*[~\u223C\uFF5E\u2013\u2014]\s*/);
    if (sides.length !== 2) return false;
    const startBce = ERA_BCE.test(sides[0]);
    if (!startBce && !ERA_CE.test(sides[0]) && ERA_BCE.test(sides[1])) {
      // "1200 ~ 900 cal BC", "4 ~ 3세기 BC": a trailing era covers both ends.
      // With a leading era ("100 ~ 기원전 50") the start is ambiguous, so it is not judged.
      if (!/(?:BCE|BC|B\.C\.?)\s*$/i.test(sides[1])) return false;
      sides[0] += (/세기|C\s/.test(sides[1].replace(/BCE|BC|B\.C\.?/gi, '')) && !/세기/.test(sides[0]) ? '세기' : '') + ' BC';
    }
    const end = parseDateBound(sides[1]);
    const start = parseDateBound(sides[0]);
    if (!start || !end) return false;
    // "기원전 5 ~ 3세기": the end inherits both the era and the century unit.
    if (startBce && !ERA_BCE.test(sides[1]) && !ERA_CE.test(sides[1])) return false;
    if (/세기/.test(sides[1]) && !/세기/.test(sides[0])) {
      const unified = parseDateBound(sides[0] + '세기');
      return unified[0] > end[1];
    }
    return start[0] > end[1];
  }

  /**
   * Validate archaeological/historical site coordinate record (EPSG:4326).
   */
  function validateSite(site) {
    const errors = [];
    if (!site.siteName || !String(site.siteName).trim()) errors.push('유적명을 입력해야 합니다.');
    const lat = Number(site.latitude);
    const lon = Number(site.longitude);
    if (isNaN(lat) || lat < -90 || lat > 90) errors.push('위도(latitude)는 -90 ~ 90 범위의 숫자여야 합니다.');
    if (isNaN(lon) || lon < -180 || lon > 180) errors.push('경도(longitude)는 -180 ~ 180 범위의 숫자여야 합니다.');
    if (isReversedDateRange(site.dateRange)) errors.push('절대연대 범위의 시작이 끝보다 늦습니다.');
    return { valid: errors.length === 0, errors: errors };
  }

  /**
   * Export archaeological/historical sites to QGIS-ready CSV (UTF-8 BOM, EPSG:4326).
   */
  function exportQgisCsv(sites, papers) {
    const paperMap = new Map();
    (papers || []).forEach(function (p) { paperMap.set(p.id, p); });

    const header = [
      'site_id', 'site_name', 'region', 'sub_region', 'latitude', 'longitude', 'crs',
      'period', 'date_range', 'site_type', 'paper_count', 'linked_paper_ids', 'linked_paper_titles', 'notes'
    ];

    const lines = [header.join(',')];
    (sites || []).forEach(function (s) {
      const linkedIds = s.linkedPaperIds || [];
      const linkedTitles = linkedIds
        .map(function (id) { return paperMap.has(id) ? paperMap.get(id).title : id; })
        .join(' | ');
      lines.push(
        [
          s.siteId,
          s.siteName,
          s.region || '',
          s.subRegion || '',
          s.latitude,
          s.longitude,
          s.crs || 'EPSG:4326',
          s.period || '',
          s.dateRange || '',
          s.siteType || '',
          linkedIds.length,
          linkedIds.join(';'),
          linkedTitles,
          s.notes || ''
        ].map(csvEscape).join(',')
      );
    });

    return '\uFEFF' + lines.join('\n');
  }

  /**
   * Export archaeological/historical sites to RFC 7946 GeoJSON (QGIS direct layer).
   */
  function exportQgisGeoJson(sites, papers) {
    const paperMap = new Map();
    (papers || []).forEach(function (p) { paperMap.set(p.id, p); });

    const features = (sites || [])
      .filter(function (s) { return validateSite(s).valid; })
      .map(function (s) {
        const linkedIds = s.linkedPaperIds || [];
        return {
          type: 'Feature',
          geometry: {
            type: 'Point',
            coordinates: [Number(s.longitude), Number(s.latitude)]
          },
          properties: {
            siteId: s.siteId,
            siteName: s.siteName,
            region: s.region || '',
            subRegion: s.subRegion || '',
            crs: s.crs || 'EPSG:4326',
            period: s.period || '',
            dateRange: s.dateRange || '',
            siteType: s.siteType || '',
            linkedPaperCount: linkedIds.length,
            linkedPaperIds: linkedIds,
            linkedPaperTitles: linkedIds.map(function (id) {
              return paperMap.has(id) ? paperMap.get(id).title : id;
            }),
            notes: s.notes || '',
            syntheticNotice: isSyntheticSite(s)
          }
        };
      });

    return {
      type: 'FeatureCollection',
      name: 'personal_research_archaeological_sites',
      features: features
    };
  }

  /**
   * Generate Literature Review Matrix grouped by research topic.
   */
  function generateLiteratureMatrix(papers, topicFilter) {
    const uniquePapers = (papers || []).filter(function (p) { return !p.isDuplicate; });
    const filtered = topicFilter && topicFilter !== 'ALL'
      ? uniquePapers.filter(function (p) { return p.topic === topicFilter; })
      : uniquePapers;

    const grouped = {};
    filtered.forEach(function (p) {
      const topic = p.topic || '미분류';
      if (!grouped[topic]) grouped[topic] = [];
      grouped[topic].push({
        id: p.id,
        citationShort: ((p.authors && p.authors[0]) || '저자미상') + (p.year ? ' (' + p.year + ')' : ''),
        title: p.title,
        journal: p.journal || '-',
        region: p.region || '-',
        period: p.period || '-',
        siteNames: (p.siteNames || []).join(', ') || '-',
        claims: (p.synthesis && p.synthesis.claims) || '(미기록)',
        evidence: (p.synthesis && p.synthesis.evidence) || '(미기록)',
        methods: (p.synthesis && p.synthesis.methods) || '(미기록)',
        limitations: (p.synthesis && p.synthesis.limitations) || '(미기록)'
      });
    });

    const topics = Object.keys(grouped).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    const mdLines = ['# 연구 주제별 문헌 검토 매트릭스', ''];

    topics.forEach(function (topic) {
      mdLines.push('## 주제: ' + topic + ' (' + grouped[topic].length + '편)');
      mdLines.push('');
      mdLines.push('| 저자(연도) | 논문 제목 · 학술지 | 지역 · 편년 · 유적 | 핵심 주장 | 근거 | 연구 방법 | 한계 |');
      mdLines.push('| --- | --- | --- | --- | --- | --- | --- |');
      grouped[topic].forEach(function (row) {
        const cleanCell = function (v) { return String(v || '').replace(/\|/g, '/').replace(/\r?\n/g, ' '); };
        mdLines.push(
          '| ' + [
            cleanCell(row.citationShort),
            cleanCell(row.title + ' (' + row.journal + ')'),
            cleanCell(row.region + ' / ' + row.period + ' / ' + row.siteNames),
            cleanCell(row.claims),
            cleanCell(row.evidence),
            cleanCell(row.methods),
            cleanCell(row.limitations)
          ].join(' | ') + ' |'
        );
      });
      mdLines.push('');
    });

    const csvHeader = ['주제', '저자(연도)', '논문 제목', '학술지', '지역', '편년', '유적명', '핵심 주장', '근거', '연구 방법', '한계'];
    const csvLines = [csvHeader.join(',')];
    topics.forEach(function (topic) {
      grouped[topic].forEach(function (row) {
        csvLines.push(
          [
            topic, row.citationShort, row.title, row.journal, row.region, row.period,
            row.siteNames, row.claims, row.evidence, row.methods, row.limitations
          ].map(csvEscape).join(',')
        );
      });
    });

    return {
      topics: topics,
      grouped: grouped,
      totalPapers: filtered.length,
      markdown: mdLines.join('\n'),
      csv: '\uFEFF' + csvLines.join('\n')
    };
  }

  /**
   * Export to Zotero-compatible CSL-JSON 1.0 array.
   */
  function exportZoteroCslJson(papers) {
    return (papers || [])
      .filter(function (p) { return !p.isDuplicate; })
      .map(function (p) {
        const csl = {
          id: p.id,
          type: p.type || 'article-journal',
          title: p.title,
          author: (p.authors || []).map(function (name) {
            if (name.includes(',')) {
              const parts = name.split(',');
              return { family: parts[0].trim(), given: parts.slice(1).join(',').trim() };
            }
            return { literal: name };
          })
        };
        if (p.year) csl.issued = { 'date-parts': [[p.year]] };
        if (p.journal) csl['container-title'] = p.journal;
        if (p.volume) csl.volume = p.volume;
        if (p.issue) csl.issue = p.issue;
        if (p.pages) csl.page = p.pages;
        if (p.doi) csl.DOI = p.doi;
        if (p.url) csl.URL = p.url;
        if (p.abstract) csl.abstract = p.abstract;
        csl.note = 'Topic: ' + p.topic + ' | Region: ' + p.region + (p.period ? ' | Period: ' + p.period : '');
        return csl;
      });
  }

  /**
   * Export to Zotero-compatible RIS format.
   */
  function exportRis(papers) {
    return (papers || [])
      .filter(function (p) { return !p.isDuplicate; })
      .map(function (p) {
        const lines = [];
        lines.push('TY  - ' + (p.type === 'book' ? 'BOOK' : (p.type === 'chapter' ? 'CHAP' : 'JOUR')));
        lines.push('TI  - ' + p.title);
        (p.authors || []).forEach(function (a) { lines.push('AU  - ' + a); });
        if (p.year) lines.push('PY  - ' + p.year);
        if (p.journal) {
          lines.push('T2  - ' + p.journal);
          lines.push('JO  - ' + p.journal);
        }
        if (p.volume) lines.push('VL  - ' + p.volume);
        if (p.issue) lines.push('IS  - ' + p.issue);
        if (p.pages) {
          const range = splitPages(p.pages);
          lines.push('SP  - ' + range.start);
          if (range.end) lines.push('EP  - ' + range.end);
        }
        if (p.doi) lines.push('DO  - ' + p.doi);
        if (p.url) lines.push('UR  - ' + p.url);
        (p.keywords || []).forEach(function (k) { lines.push('KW  - ' + k); });
        if (p.abstract) lines.push('AB  - ' + p.abstract);
        lines.push('N1  - Topic: ' + p.topic + ' | Region: ' + p.region + (p.period ? ' | Period: ' + p.period : ''));
        lines.push('ER  - ');
        return lines.join('\n');
      })
      .join('\n\n');
  }

  /**
   * Export to BibTeX (.bib) format.
   */
  function exportBibtex(papers) {
    return (papers || [])
      .filter(function (p) { return !p.isDuplicate; })
      .map(function (p) {
        const bibType = p.type === 'book' ? 'book' : (p.type === 'chapter' ? 'incollection' : 'article');
        const key = String(p.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        const fields = [
          '  title = {' + p.title + '}',
          '  author = {' + (p.authors || []).join(' and ') + '}'
        ];
        if (p.year) fields.push('  year = {' + p.year + '}');
        if (p.journal) fields.push('  journal = {' + p.journal + '}');
        if (p.volume) fields.push('  volume = {' + p.volume + '}');
        if (p.issue) fields.push('  number = {' + p.issue + '}');
        if (p.pages) fields.push('  pages = {' + [splitPages(p.pages).start, splitPages(p.pages).end].filter(Boolean).join('--') + '}');
        if (p.doi) fields.push('  doi = {' + p.doi + '}');
        if (p.topic) fields.push('  topic = {' + p.topic + '}');
        if (p.region) fields.push('  region = {' + p.region + '}');
        if (p.period) fields.push('  period = {' + p.period + '}');
        if (p.keywords && p.keywords.length) fields.push('  keywords = {' + p.keywords.join(', ') + '}');
        return '@' + bibType + '{' + key + ',\n' + fields.join(',\n') + '\n}';
      })
      .join('\n\n');
  }

  /**
   * Build Personal AI OS compatible JSON (`personal-ai-os.research.v1`).
   */
  function buildPersonalAiOsResearchExport(params) {
    const papers = params.papers || [];
    const sites = params.sites || [];
    const citations = params.citations || [];
    const duplicateGroups = params.duplicateGroups || [];
    const matrix = generateLiteratureMatrix(papers, 'ALL');

    const topicCounts = {};
    const regionCounts = {};
    const periodCounts = {};
    papers.filter(function (p) { return !p.isDuplicate; }).forEach(function (p) {
      topicCounts[p.topic || '미분류'] = (topicCounts[p.topic || '미분류'] || 0) + 1;
      regionCounts[p.region || '미상'] = (regionCounts[p.region || '미상'] || 0) + 1;
      if (p.period) periodCounts[p.period] = (periodCounts[p.period] || 0) + 1;
    });

    return {
      schema: SCHEMA_VERSION,
      meta: {
        module: 'personal-research-toolkit',
        moduleVersion: MODULE_VERSION,
        exportedAt: params.referenceDate || new Date().toISOString(),
        privateResearchOnly: true,
        publicDistribution: false,
        readOnlyLedgerPolicy: true,
        autoDeleteAllowed: false,
        externalApiUsed: false,
        zoteroCompatible: ['CSL-JSON', 'RIS', 'BibTeX'],
        qgisCompatible: ['CSV (EPSG:4326)', 'GeoJSON (RFC 7946)']
      },
      stats: {
        totalPaperRecords: papers.length,
        uniquePaperCount: papers.filter(function (p) { return !p.isDuplicate; }).length,
        duplicateGroupCount: duplicateGroups.length,
        citationEdgeCount: citations.length,
        siteCount: sites.length,
        topicCounts: topicCounts,
        regionCounts: regionCounts,
        periodCounts: periodCounts
      },
      duplicateGroups: duplicateGroups,
      citations: citations,
      sites: sites,
      literatureMatrix: {
        topics: matrix.topics,
        grouped: matrix.grouped
      },
      papers: papers
    };
  }

  return {
    SCHEMA_VERSION: SCHEMA_VERSION,
    RELATION_LABELS: RELATION_LABELS,
    filterPapers: filterPapers,
    analyzeCitationGraph: analyzeCitationGraph,
    validateSite: validateSite,
    isReversedDateRange: isReversedDateRange,
    exportQgisCsv: exportQgisCsv,
    exportQgisGeoJson: exportQgisGeoJson,
    generateLiteratureMatrix: generateLiteratureMatrix,
    exportZoteroCslJson: exportZoteroCslJson,
    exportRis: exportRis,
    exportBibtex: exportBibtex,
    buildPersonalAiOsResearchExport: buildPersonalAiOsResearchExport
  };
});
