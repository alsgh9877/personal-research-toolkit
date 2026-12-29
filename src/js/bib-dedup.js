/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: Non-Destructive Bibliographic Duplicate Detector
 * Detects duplicates via:
 *   1. Same DOI, and the title or an author also agrees
 *   2. Same normalized title + same (or missing) year, and authors do not conflict
 *   3. Title token similarity (>= 0.75) + same (or missing) year + shared author
 * Pairs that look alike but conflict (other DOI, other year, same DOI on an unrelated
 * title) are returned in `reviewPairs` instead of being grouped, because exports skip
 * every record marked as a duplicate.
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
      .normalize('NFKC')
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

  function doiKey(raw) {
    let doi = String(raw || '').trim();
    try { doi = decodeURIComponent(doi); } catch (e) { /* keep a DOI with a stray % as written */ }
    return doi.replace(/^(https?:\/\/(dx\.)?doi\.org\/|doi:\s*)/i, '').trim().toLowerCase();
  }

  /** Volume, part and year numbers of a title in order: "보고서 Ⅱ" and "보고서 2" both give "2". */
  const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10 };
  function numberKey(normTitle) {
    return (normTitle.match(/\p{N}+|(?<!\p{L})(?:[ivx]+|[상중하])(?!\p{L})/gu) || [])
      .map(function (t) { return ROMAN[t] || t.replace(/^0+(?=\d)/, ''); })
      .join(',');
  }

  function authorKeys(paper) {
    return (paper.authors || []).map(function (a) {
      return normalizeText(a).split(' ').sort().join(' ');
    }).filter(Boolean);
  }

  /** 'same' | 'differ' | 'unknown' (missing, or written in different scripts). */
  function compareAuthors(a, b) {
    if (!a._authors.length || !b._authors.length) return 'unknown';
    if (a._firstAuthor === b._firstAuthor) return 'same';
    if (a._authors.some(function (x) { return b._authors.indexOf(x) !== -1; })) return 'same';
    const hangul = function (p) { return /\p{Script=Hangul}/u.test(p._authors.join('')); };
    return hangul(a) === hangul(b) ? 'differ' : 'unknown';
  }

  /** Decide one pair: { verdict: 'dup' | 'review', reason } or null when unrelated. */
  function judgePair(a, b) {
    const authors = compareAuthors(a, b);
    const sameTitle = !!a._normTitle && a._normTitle === b._normTitle;
    const sim = sameTitle ? 1 : jaccard(a._tokens, b._tokens);

    if (a._doi && a._doi === b._doi) {
      return sim >= 0.5 || authors === 'same'
        ? { verdict: 'dup', reason: 'DOI 일치 (' + a._doi + ')' }
        : { verdict: 'review', reason: 'DOI는 같지만 제목·저자가 다름' };
    }
    if (!sameTitle && (sim < 0.75 || authors !== 'same')) return null;
    if (authors === 'differ') return null;
    if (!sameTitle && a._numbers !== b._numbers) {
      return a._numbers && b._numbers ? null : { verdict: 'review', reason: '한쪽 제목에만 권·차수 번호가 있음' };
    }
    if (a._doi && b._doi) {
      return sameTitle ? { verdict: 'review', reason: '제목은 같지만 DOI가 다름' } : null;
    }
    if (a.year && b.year && a.year !== b.year) {
      return sameTitle || Math.abs(a.year - b.year) <= 1
        ? { verdict: 'review', reason: '제목·저자는 비슷하지만 연도가 다름' } : null;
    }
    if (authors === 'unknown' && a._authors.length && b._authors.length) {
      return { verdict: 'review', reason: '제목·연도는 같지만 저자 표기 문자가 다름' };
    }
    return {
      verdict: 'dup',
      reason: sameTitle ? '정규화 제목·연도 일치'
        : '제목 유사도 ' + Math.round(sim * 100) + '% · 저자·연도 일치'
    };
  }

  /** Records that must not end up in one group through a third, less complete record. */
  function conflicts(a, b) {
    if (a._doi && b._doi) return a._doi !== b._doi;
    if (compareAuthors(a, b) === 'differ') return true;
    if (a._numbers !== b._numbers) return true;
    return !a._doi && !b._doi && !!a.year && !!b.year && a.year !== b.year;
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
        _firstAuthor: firstAuthorKey(p),
        _authors: authorKeys(p),
        _numbers: numberKey(normalizeText(p.title)),
        _doi: doiKey(p.doi)
      });
    });

    // Union-Find for clustering duplicate pairs
    const parent = items.map(function (_, i) { return i; });
    const groupOf = items.map(function (_, i) { return [i]; });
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
        groupOf[ri] = groupOf[ri].concat(groupOf[rj]);
        reasonMap.set(ri, reasonMap.get(ri) || reason);
      }
    }

    // [성능병목 수정 2026-12-10] 전수 쌍 O(N^2) -> 후보 블록킹.
    // 세 규칙 모두 동일 DOI / 동일 정규화 제목 / 공통 저자를 요구하므로
    // 블록 내 후보만 검사해도 결과(클러스터)는 동일하다. 측정: 1k=81ms, 3k=612ms, 10k=7,720ms (제곱 증가)
    const _blocks = new Map();
    function _block(key, idx) {
      if (!key) return;
      if (!_blocks.has(key)) _blocks.set(key, []);
      _blocks.get(key).push(idx);
    }
    items.forEach(function (it, idx) {
      if (it._doi) _block('doi:' + it._doi, idx);
      if (it._normTitle) _block('title:' + it._normTitle, idx);
      new Set(it._authors.concat(it._firstAuthor)).forEach(function (key) {
        if (key) _block('author:' + key, idx);
      });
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
    const dupPairs = [];
    const reviews = [];
    _pairs.forEach(function (code) {
      const i = Math.floor(code / items.length);
      const j = code % items.length;
      const result = judgePair(items[i], items[j]);
      if (!result) return;
      const pair = { i: i, j: j, reason: result.reason };
      if (result.verdict === 'review') reviews.push(pair);
      else if (items[i]._doi && items[i]._doi === items[j]._doi) union(i, j, pair.reason);
      else dupPairs.push(pair);
    });
    // DOI matches are grouped first; weaker matches may not bridge conflicting records.
    dupPairs.forEach(function (pair) {
      const left = groupOf[find(pair.i)];
      const right = groupOf[find(pair.j)];
      if (left === right) return;
      const blocked = left.some(function (x) {
        return right.some(function (y) { return conflicts(items[x], items[y]); });
      });
      if (blocked) reviews.push({ i: pair.i, j: pair.j, reason: '서로 다른 문헌 양쪽과 비슷함' });
      else union(pair.i, pair.j, pair.reason);
    });
    const brief = function (p) {
      return { id: p.id, title: p.title, authors: p.authors, year: p.year, doi: p.doi };
    };
    const reviewPairs = reviews.filter(function (r) { return find(r.i) !== find(r.j); }).map(function (r) {
      const a = items[r.i];
      const b = items[r.j];
      return { ids: [a.id, b.id], reason: r.reason, members: [brief(a), brief(b)] };
    });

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
      delete copy._authors;
      delete copy._numbers;
      delete copy._doi;
      return copy;
    });

    return {
      papers: cleaned,
      duplicateGroups: duplicateGroups,
      reviewPairs: reviewPairs,
      stats: {
        totalRecords: cleaned.length,
        uniquePaperCount: cleaned.length - duplicateRecordCount,
        duplicateGroupCount: duplicateGroups.length,
        duplicateRecordCount: duplicateRecordCount,
        reviewPairCount: reviewPairs.length
      }
    };
  }

  return {
    detectDuplicates: detectDuplicates,
    normalizeText: normalizeText
  };
});
