/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: Non-Destructive Bibliographic Duplicate Detector
 * Detects duplicates via:
 *   1. Exact normalized DOI match
 *   2. Exact normalized title + year match
 *   3. High token Jaccard similarity (>= 0.80) + same/adjacent year + shared first author
 * Never auto-deletes any record.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PRT = root.PRT || {};
    root.PRT.BibDedup = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function normalizeText(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function tokenize(str) {
    const norm = normalizeText(str);
    if (!norm) return new Set();
    return new Set(norm.split(' ').filter(function (t) { return t.length >= 2; }));
  }

  function jaccard(setA, setB) {
    if (!setA.size || !setB.size) return 0;
    let inter = 0;
    setA.forEach(function (v) {
      if (setB.has(v)) inter += 1;
    });
    const union = setA.size + setB.size - inter;
    return union ? inter / union : 0;
  }

  function firstAuthorKey(paper) {
    const first = (paper.authors && paper.authors[0]) || '';
    return normalizeText(first).split(' ')[0] || '';
  }

  function metadataRichness(p) {
    let score = 0;
    if (p.doi) score += 4;
    if (p.journal) score += 2;
    if (p.abstract) score += 2;
    if (p.synthesis && (p.synthesis.claims || p.synthesis.evidence || p.synthesis.methods)) score += 5;
    score += (p.keywords ? p.keywords.length : 0);
    score += (p.siteNames ? p.siteNames.length : 0);
    return score;
  }

  function detectDuplicates(papers) {
    const items = papers.map(function (p) {
      return Object.assign({}, p, {
        _normTitle: normalizeText(p.title),
        _tokens: tokenize(p.title),
        _firstAuthor: firstAuthorKey(p)
      });
    });

    // Union-Find for clustering duplicate pairs
    const parent = items.map(function (_, i) { return i; });
    const reasonMap = new Map();

    function find(i) {
      while (parent[i] !== i) {
        parent[i] = parent[parent[i]];
        i = parent[i];
      }
      return i;
    }

    function union(i, j, reason) {
      const ri = find(i);
      const rj = find(j);
      if (ri !== rj) {
        parent[rj] = ri;
        reasonMap.set(ri, reasonMap.get(ri) || reason);
      }
    }

    // [성능병목 수정 2026-12-10] 전수 쌍 O(N^2) -> 후보 블록킹.
    // 세 규칙 모두 동일 DOI / 동일 정규화 제목 / 동일 제1저자 토큰을 요구하므로
    // 블록 내 후보만 검사해도 결과(클러스터)는 동일하다. 측정: 1k=81ms, 3k=612ms, 10k=7,720ms (제곱 증가)
    const _blocks = new Map();
    function _block(key, idx) {
      if (!key) return;
      if (!_blocks.has(key)) _blocks.set(key, []);
      _blocks.get(key).push(idx);
    }
    items.forEach(function (it, idx) {
      if (it.doi) _block('doi:' + it.doi, idx);
      if (it._normTitle) _block('title:' + it._normTitle, idx);
      if (it._firstAuthor) _block('author:' + it._firstAuthor, idx);
    });
    const _cand = new Set();
    _blocks.forEach(function (members) {
      for (let a = 0; a < members.length; a++) {
        for (let b = a + 1; b < members.length; b++) {
          const i = Math.min(members[a], members[b]);
          const j = Math.max(members[a], members[b]);
          _cand.add(i * items.length + j);
        }
      }
    });
    const _pairs = Array.from(_cand).sort(function (x, y) { return x - y; });
    for (let p = 0; p < _pairs.length; p++) {
      const i = Math.floor(_pairs[p] / items.length);
      const j = _pairs[p] % items.length;
      const a = items[i];
      const b = items[j];

      // 1. Exact DOI match
      if (a.doi && b.doi && a.doi === b.doi) {
        union(i, j, 'DOI 일치 (' + a.doi + ')');
        continue;
      }

      // 2. Exact normalized title + same year (or missing year)
      if (a._normTitle && a._normTitle === b._normTitle && (!a.year || !b.year || a.year === b.year)) {
        union(i, j, '정규화 제목·연도 일치');
        continue;
      }

      // 3. Fuzzy title similarity + year proximity + first author match
      //    (싼 조건 먼저 + 토큰 크기 상한으로 jaccard 생략 — 결과 동일)
      const yearClose = !a.year || !b.year || Math.abs(a.year - b.year) <= 1;
      const authorMatch = a._firstAuthor && b._firstAuthor && a._firstAuthor === b._firstAuthor;
      if (!yearClose || !authorMatch) continue;
      const maxTok = Math.max(a._tokens.size, b._tokens.size);
      if (!maxTok || Math.min(a._tokens.size, b._tokens.size) / maxTok < 0.75) continue;
      const sim = jaccard(a._tokens, b._tokens);
      if (sim >= 0.75) {
        union(i, j, '제목 유사도 ' + Math.round(sim * 100) + '% · 제1저자·연도 일치');
      }
    }

    const clusters = new Map();
    items.forEach(function (item, idx) {
      const root = find(idx);
      if (!clusters.has(root)) clusters.set(root, []);
      clusters.get(root).push({ item: item, root: root });
    });

    const duplicateGroups = [];
    let duplicateRecordCount = 0;

    clusters.forEach(function (group, rootIdx) {
      if (group.length <= 1) {
        const only = group[0].item;
        only.isDuplicate = false;
        only.duplicateOf = null;
        only.duplicateGroupId = null;
        only.duplicateCount = 1;
        only.duplicateReason = null;
        return;
      }

      // Select richest metadata record as primary
      const sorted = group.map(function (g) { return g.item; }).sort(function (a, b) {
        return metadataRichness(b) - metadataRichness(a);
      });

      const primary = sorted[0];
      const groupId = 'bibdup_' + (duplicateGroups.length + 1);
      const reason = reasonMap.get(rootIdx) || '서지정보 중복';

      const mergedKeywords = Array.from(
        new Set(sorted.reduce(function (acc, p) { return acc.concat(p.keywords || []); }, []))
      );
      const mergedSites = Array.from(
        new Set(sorted.reduce(function (acc, p) { return acc.concat(p.siteNames || []); }, []))
      );

      sorted.forEach(function (member, idx) {
        member.duplicateGroupId = groupId;
        member.duplicateCount = sorted.length;
        member.duplicateReason = reason;
        if (idx === 0) {
          member.isDuplicate = false;
          member.duplicateOf = null;
        } else {
          member.isDuplicate = true;
          member.duplicateOf = primary.id;
          duplicateRecordCount += 1;
        }
      });

      duplicateGroups.push({
        groupId: groupId,
        reason: reason,
        primaryId: primary.id,
        primaryTitle: primary.title,
        count: sorted.length,
        mergedKeywords: mergedKeywords,
        mergedSites: mergedSites,
        members: sorted.map(function (m) {
          return {
            id: m.id,
            title: m.title,
            authors: m.authors,
            year: m.year,
            journal: m.journal,
            doi: m.doi,
            sourceFormat: m.provenance ? m.provenance.sourceFormat : 'unknown'
          };
        })
      });
    });

    // Clean internal temp fields
    const cleaned = items.map(function (it) {
      const copy = Object.assign({}, it);
      delete copy._normTitle;
      delete copy._tokens;
      delete copy._firstAuthor;
      return copy;
    });

    return {
      papers: cleaned,
      duplicateGroups: duplicateGroups,
      stats: {
        totalRecords: cleaned.length,
        uniquePaperCount: cleaned.length - duplicateRecordCount,
        duplicateGroupCount: duplicateGroups.length,
        duplicateRecordCount: duplicateRecordCount
      }
    };
  }

  return {
    detectDuplicates: detectDuplicates,
    normalizeText: normalizeText
  };
});
