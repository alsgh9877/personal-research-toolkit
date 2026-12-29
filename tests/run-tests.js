#!/usr/bin/env node
/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Automated Unit, Integration & Policy Compliance Test Suite
 * Zero external npm dependencies (Node.js built-in assert, fs, path, zlib).
 */
'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const BibParsers = require(path.join(ROOT, 'src/js/bib-parsers.js'));
const BibDedup = require(path.join(ROOT, 'src/js/bib-dedup.js'));
const ResearchEngine = require(path.join(ROOT, 'src/js/research-engine.js'));
const SampleData = require(path.join(ROOT, 'src/js/sample-data.js'));

const results = [];

async function runTest(id, name, fn) {
  const start = Date.now();
  try {
    await fn();
    const durationMs = Date.now() - start;
    results.push({ id, name, status: 'PASS', durationMs, detail: '' });
    console.log(`[PASS] ${id} — ${name} (${durationMs}ms)`);
  } catch (err) {
    const durationMs = Date.now() - start;
    results.push({ id, name, status: 'FAIL', durationMs, detail: err.message });
    console.error(`[FAIL] ${id} — ${name}: ${err.message}`);
  }
}

async function main() {
  // T01: Real Excel (.xlsx) import
  await runTest('T01', 'Excel (.xlsx) 바이너리 워크북 로컬 파싱 (OOXML 무의존 리더)', async () => {
    const xlsxBuf = fs.readFileSync(path.join(ROOT, 'samples/research_sample.xlsx'));
    const res = await BibParsers.parseXlsx(xlsxBuf, 'research_sample.xlsx');
    assert.strictEqual(res.format, 'xlsx');
    assert.strictEqual(res.papers.length, 4);
    assert.strictEqual(res.warnings.length, 0);
    assert.strictEqual(res.papers[0].region, '충청권');
    assert.ok(res.papers[0].synthesis.claims.includes('가시권'));
  });

  // T02: CSV parser
  await runTest('T02', 'CSV 서지·분석 기록 파싱 (RFC 4180 및 한/영 헤더 매핑)', () => {
    const res = BibParsers.parseCsv(SampleData.SAMPLE_CSV, 'research_sample.csv');
    assert.strictEqual(res.format, 'csv');
    assert.strictEqual(res.papers.length, 4);
    assert.strictEqual(res.papers[1].period, '신석기');
    assert.ok(res.papers[1].synthesis.evidence.includes('δ18O'));
  });

  // T03: RIS parser
  await runTest('T03', 'RIS 형식 파싱 (Zotero/RISS 표준 태그 및 N1 메타데이터)', () => {
    const res = BibParsers.parseRis(SampleData.SAMPLE_RIS, 'research_sample.ris');
    assert.strictEqual(res.format, 'ris');
    assert.strictEqual(res.papers.length, 2);
    assert.strictEqual(res.papers[1].topic, '묘제·사회구조');
    assert.strictEqual(res.papers[1].region, '영남권');
  });

  // T04: BibTeX parser
  await runTest('T04', 'BibTeX (.bib) 파싱 (@article, 중첩 중괄호, and 저자 분리)', () => {
    const res = BibParsers.parseBibtex(SampleData.SAMPLE_BIBTEX, 'research_sample.bib');
    assert.strictEqual(res.format, 'bibtex');
    assert.strictEqual(res.papers.length, 2);
    assert.deepStrictEqual(res.papers[0].authors, ['최예시', '정가설']);
    assert.strictEqual(res.papers[1].period, '조선시대');
  });

  // T05: Zotero CSL-JSON parser
  await runTest('T05', 'Zotero CSL-JSON 파싱 (author 객체, issued date-parts, DOI)', () => {
    const res = BibParsers.parseJson(SampleData.SAMPLE_CSL_JSON, 'research_sample.json');
    assert.strictEqual(res.format, 'zotero-csl-json');
    assert.strictEqual(res.papers.length, 1);
    assert.strictEqual(res.papers[0].year, 2026);
    assert.strictEqual(res.papers[0].doi, '10.9999/synth.2026.007');
    assert.ok(res.papers[0].authors[0].includes('Synthetic'));
  });

  const mergedPapers = []
    .concat(BibParsers.parseCsv(SampleData.SAMPLE_CSV, 'research_sample.csv').papers)
    .concat(BibParsers.parseRis(SampleData.SAMPLE_RIS, 'research_sample.ris').papers)
    .concat(BibParsers.parseBibtex(SampleData.SAMPLE_BIBTEX, 'research_sample.bib').papers)
    .concat(BibParsers.parseJson(SampleData.SAMPLE_CSL_JSON, 'research_sample.json').papers);

  const dedup = BibDedup.detectDuplicates(mergedPapers);

  // T06: Bibliographic Duplicate Detection
  await runTest('T06', '비파괴적 서지정보 중복 탐지 (DOI 일치 + 유사 제목·제1저자·연도 일치)', () => {
    assert.strictEqual(dedup.papers.length, 9, '원본 레코드 9건이 삭제 없이 보존되어야 함');
    assert.strictEqual(dedup.stats.duplicateGroupCount, 2);
    assert.strictEqual(dedup.stats.duplicateRecordCount, 2);
    assert.strictEqual(dedup.stats.uniquePaperCount, 7);

    const doiGroup = dedup.duplicateGroups.find((g) => g.reason.includes('DOI'));
    assert.ok(doiGroup, 'DOI 일치 중복 그룹이 탐지되어야 함');
    assert.ok(doiGroup.mergedKeywords.includes('RIS중복검증'));
  });

  await runTest('T06B', '다른 문헌은 합치지 않고, 애매한 쌍은 확인 필요로 표시', () => {
    const run = (...rows) => {
      const out = BibDedup.detectDuplicates(rows.map(([title, author, year, doi], i) => (
        { id: 'r' + i, title: title, authors: author ? [author] : [], year: year, doi: doi || '' })));
      return [out.stats.duplicateRecordCount, out.reviewPairs.length];
    };
    // 합침
    assert.deepStrictEqual(run(['가상 에너지 연구', '가상갑', 2023, '10.5555/e.1'], ['가상 에너지 연구', '가상갑', 2024, 'https://doi.org/10.5555/E.1']), [1, 0]);
    assert.deepStrictEqual(run(['가상 교육 연구', '가상갑', 2024], ['가상 교육 연구', '가상갑', 2024, '10.5555/ed.1']), [1, 0]);
    // 서로 다른 문헌
    assert.deepStrictEqual(run(['머리말', '가상갑', 2024], ['머리말', '가상병', 2024]), [0, 0]);
    assert.deepStrictEqual(run(['가상 고분군 발굴조사 보고서 1', '가상박물관', 2024], ['가상 고분군 발굴조사 보고서 2', '가상박물관', 2024]), [0, 0]);
    assert.deepStrictEqual(run(['가상 고분군 발굴조사 보고서 Ⅰ', '가상박물관', 2024], ['가상 고분군 발굴조사 보고서 Ⅱ', '가상박물관', 2024]), [0, 0]);
    // 사람이 확인
    assert.deepStrictEqual(run(['가상 기후 연구', '가상갑', 2023, '10.5555/pre.1'], ['가상 기후 연구', '가상갑', 2024, '10.5555/jnl.9']), [0, 1]);
    assert.deepStrictEqual(run(['가상 연례 보고', '가상갑', 2023], ['가상 연례 보고', '가상갑', 2024]), [0, 1]);
    assert.deepStrictEqual(run(['가상 숲 연구', '가상갑', 2023, '10.5555/f.1'], ['다른 바다 보고', '가상병', 2024, '10.5555/f.1']), [0, 1]);
    // DOI가 다른 두 문헌을 DOI 없는 기록이 이어 붙이지 않음
    assert.strictEqual(run(['가상 기후 연구', '가상갑', 2024, '10.5555/a'], ['가상 기후 연구', '가상갑', 2024], ['가상 기후 연구', '가상갑', 2024, '10.5555/c'])[0], 1);
  });

  // T07: Multi-facet Search & Filtering
  await runTest('T07', '저자·연도·제목·학술지·주제·지역별 다중 검색 및 필터링', () => {
    const byRegion = ResearchEngine.filterPapers(dedup.papers, { region: '충청권', duplicateFilter: 'unique_only' });
    assert.strictEqual(byRegion.length, 2);

    const byYear = ResearchEngine.filterPapers(dedup.papers, { yearFrom: 2024, yearTo: 2026, duplicateFilter: 'unique_only' });
    assert.strictEqual(byYear.length, 4);

    const byQuery = ResearchEngine.filterPapers(dedup.papers, { query: 'XRF', duplicateFilter: 'unique_only' });
    assert.strictEqual(byQuery.length, 1);
    assert.strictEqual(byQuery[0].journal, '모의도자사논총');
  });

  // T08: Paper Synthesis Notes
  await runTest('T08', '논문별 핵심 주장·근거·연구 방법·한계 구조화 기록 검증', () => {
    const p1 = dedup.papers.find((p) => p.id === 'p_synth_01');
    assert.ok(p1.synthesis.claims.length > 10);
    assert.ok(p1.synthesis.evidence.length > 10);
    assert.ok(p1.synthesis.methods.length > 10);
    assert.ok(p1.synthesis.limitations.length > 10);
  });

  // T09: Citation & Cross-Reference Graph
  await runTest('T09', '연구자료 간 상호 참조 및 인용 관계 그래프 분석', () => {
    const graph = ResearchEngine.analyzeCitationGraph(dedup.papers, SampleData.SAMPLE_CITATIONS);
    assert.strictEqual(graph.edgeCount, 4);
    assert.strictEqual(graph.rankedHubs[0].id, 'p_synth_01');
    assert.strictEqual(graph.rankedHubs[0].inDegree, 2);
    assert.strictEqual(graph.resolvedEdges[0].relationLabel, '방법론 확장 (Extends)');
  });

  // T10: Site Coordinate & Chronology Validation
  await runTest('T10', '유적명·지역·좌표(EPSG:4326)·편년 유효성 검증', () => {
    SampleData.SAMPLE_SITES.forEach((s) => {
      assert.strictEqual(ResearchEngine.validateSite(s).valid, true);
    });
    const invalid = ResearchEngine.validateSite({ siteName: '오류유적', latitude: 120.5, longitude: 127.0 });
    assert.strictEqual(invalid.valid, false);
  });

  // T11: QGIS CSV & GeoJSON Export
  await runTest('T11', 'QGIS용 CSV(UTF-8 BOM) 및 GeoJSON(RFC 7946 Point) 내보내기 검증', () => {
    const qCsv = ResearchEngine.exportQgisCsv(SampleData.SAMPLE_SITES, dedup.papers);
    assert.ok(qCsv.startsWith('\uFEFFsite_id,site_name,region'));
    assert.ok(qCsv.includes('EPSG:4326'));
    assert.ok(qCsv.includes('가상리 청동기 취락 유적'));

    const geo = ResearchEngine.exportQgisGeoJson(SampleData.SAMPLE_SITES, dedup.papers);
    assert.strictEqual(geo.type, 'FeatureCollection');
    assert.strictEqual(geo.features.length, 6);
    // RFC 7946 coordinate order must be [longitude, latitude]
    assert.deepStrictEqual(geo.features[0].geometry.coordinates, [127.4892, 36.6421]);
    assert.strictEqual(geo.features[0].properties.linkedPaperCount, 2);
  });

  // T12: Topic Literature Review Matrix
  await runTest('T12', '연구 주제별 문헌 검토 매트릭스 생성 (Markdown · CSV)', () => {
    const matrix = ResearchEngine.generateLiteratureMatrix(dedup.papers, 'ALL');
    assert.strictEqual(matrix.totalPapers, 7);
    assert.strictEqual(matrix.topics.length, 7);
    assert.ok(matrix.markdown.includes('# 연구 주제별 문헌 검토 매트릭스'));
    assert.ok(matrix.markdown.includes('| 저자(연도) | 논문 제목 · 학술지 |'));
    assert.ok(matrix.csv.includes('핵심 주장,근거,연구 방법,한계'));
  });

  // T13: Zotero & Personal AI OS JSON Compatibility & Round-Trip
  await runTest('T13', 'Zotero(CSL-JSON·RIS·BibTeX) 및 Personal AI OS JSON(v1) 호환·왕복 검증', () => {
    const csl = ResearchEngine.exportZoteroCslJson(dedup.papers);
    assert.strictEqual(csl.length, 7);
    const reCsl = BibParsers.parseJson(JSON.stringify(csl), 'zotero-csl.json');
    assert.strictEqual(reCsl.format, 'zotero-csl-json');
    assert.strictEqual(reCsl.papers.length, 7);

    const risOut = ResearchEngine.exportRis(dedup.papers);
    const reRis = BibParsers.parseRis(risOut, 'export.ris');
    assert.strictEqual(reRis.papers.length, 7);

    const bibOut = ResearchEngine.exportBibtex(dedup.papers);
    const reBib = BibParsers.parseBibtex(bibOut, 'export.bib');
    assert.strictEqual(reBib.papers.length, 7);

    const paios = ResearchEngine.buildPersonalAiOsResearchExport({
      papers: dedup.papers,
      sites: SampleData.SAMPLE_SITES,
      citations: SampleData.SAMPLE_CITATIONS,
      duplicateGroups: dedup.duplicateGroups,
      referenceDate: SampleData.DEFAULT_REFERENCE_DATE
    });
    assert.strictEqual(paios.schema, 'personal-ai-os.research.v1');
    assert.strictEqual(paios.meta.privateResearchOnly, true);
    assert.strictEqual(paios.meta.publicDistribution, false);
    assert.strictEqual(paios.meta.externalApiUsed, false);

    const rePaios = BibParsers.parseJson(JSON.stringify(paios), 'paios.json');
    assert.strictEqual(rePaios.format, 'personal-ai-os-research-json');
    assert.strictEqual(rePaios.papers.length, 9);
    assert.strictEqual(rePaios.sites.length, 6);
    assert.strictEqual(rePaios.citations.length, 4);
  });

  // T14: Private-use & Zero-Network Policy Audit
  await runTest('T14', '보안·비공개 원칙 정적 감사 (외부 API·CDN·인증·네트워크 호출 0건)', () => {
    const files = [
      'index.html',
      'src/css/styles.css',
      'src/js/xlsx-reader.js',
      'src/js/bib-parsers.js',
      'src/js/bib-dedup.js',
      'src/js/research-engine.js',
      'src/js/sample-data.js',
      'src/js/app.js'
    ];
    const forbidden = [
      /\bfetch\s*\(/,
      /\bXMLHttpRequest\b/,
      /openai\.com|anthropic\.com|generativelanguage\.googleapis\.com/,
      /Authorization\s*:/i,
      /cdn\.jsdelivr\.net|unpkg\.com|fonts\.googleapis\.com/
    ];
    files.forEach((rel) => {
      const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      forbidden.forEach((pat) => {
        assert.strictEqual(pat.test(text), false, `${rel}에서 금지 패턴 발견: ${pat}`);
      });
    });
  });

  await runTest('T_DOMAIN', '실제 유적 표시, 쪽수 줄표, 뒤바뀐 연대 범위', () => {
    const real = { siteId: 'U1', siteName: '사용자 유적', latitude: 35.2, longitude: 128.9 };
    const geo = ResearchEngine.exportQgisGeoJson([real].concat(SampleData.SAMPLE_SITES), []);
    assert.strictEqual(geo.features[0].properties.syntheticNotice, false);
    assert.ok(geo.features.slice(1).every((f) => f.properties.syntheticNotice === true));

    ['1-20', '1–20', '1—20', '1~20', '1 – 20'].forEach((pages) => {
      const paper = { id: 'a', title: 't', authors: ['김가상'], pages: pages, topic: 'x', region: 'y' };
      const ris = ResearchEngine.exportRis([paper]);
      assert.ok(/^SP  - 1$/m.test(ris) && /^EP  - 20$/m.test(ris), pages);
      assert.ok(ResearchEngine.exportBibtex([paper]).includes('pages = {1--20}'), pages);
    });

    const reversed = ResearchEngine.isReversedDateRange;
    ['BCE 500 ~ BCE 900', 'CE 670 ~ CE 550', 'CE 100 ~ BCE 100', '5세기 ~ 4세기', '기원전 1세기 ~ 기원전 3세기',
      '900 ~ 1200 cal BC', 'BC 900 ~ BC 1,200', '3 ~ 4세기 BC']
      .forEach((v) => assert.strictEqual(reversed(v), true, v));
    ['BCE 900 ~ BCE 500', 'BCE 100 ~ CE 100', '3세기 ~ 5세기', '3 ~ 5세기', '4세기 ~ 4세기', '기원전 5 ~ 3세기',
      '기원전 1세기 ~ 기원후 1세기', '3000 BP ~ 2500 BP', '1200 ~ 900 BC', '1,200~900 cal BC',
      'BC 1,200 ~ BC 900', '4 ~ 3세기 BC', '1200 ~ 900 B.C.', '100 ~ 기원전 50', '미상', ''].forEach((v) => assert.strictEqual(reversed(v), false, v));
    assert.strictEqual(ResearchEngine.validateSite(Object.assign({ dateRange: 'CE 670 ~ CE 550' }, real)).valid, false);
  });

  // 가상 화면으로 app.js를 실행한다. 같은 store로 다시 열면 새로고침과 같다.
  function openApp(store, opts) {
    const o = Object.assign({ mode: 'append' }, opts);
    const els = {};
    const makeEl = () => {
      const on = {};
      return {
        value: '', textContent: '', innerHTML: '', style: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
        addEventListener: (t, f) => { (on[t] = on[t] || []).push(f); },
        fire: (t, e) => (on[t] || []).map((f) => f(e)),
        setAttribute() {}, getAttribute: () => null, querySelectorAll: () => [], querySelector: () => null, closest: () => null
      };
    };
    const body = makeEl();
    let ready;
    const document = {
      body, documentElement: makeEl(),
      getElementById: (id) => els[id] || (els[id] = makeEl()),
      querySelectorAll: () => [],
      querySelector: (s) => (s.includes('import-mode') ? { value: o.mode } : null),
      createElement: makeEl,
      addEventListener: (t, f) => { if (t === 'DOMContentLoaded') ready = f; }
    };
    const localStorage = {
      getItem: (k) => (k in store ? store[k] : null),
      setItem: (k, v) => {
        if (o.failKeys && o.failKeys.includes(k) && v !== o.allow) throw new Error('QuotaExceededError');
        store[k] = String(v);
      },
      removeItem: (k) => { delete store[k]; }
    };
    const window = { PRT: { BibParsers, BibDedup, ResearchEngine, SampleData }, confirm: () => o.confirm !== false };
    class FormData { constructor(f) { this.f = f; } get(k) { return k in this.f.fields ? this.f.fields[k] : null; } }
    const context = { window, document, localStorage, FormData, navigator: {}, setTimeout: () => 0, clearTimeout() {}, console };
    vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/js/app.js'), 'utf8'), context);
    ready();
    const nav = () => [...document.getElementById('desktop-nav').innerHTML.matchAll(/nav-badge">([^<]*)</g)].map((m) => m[1]);
    return {
      store, opts: o,
      toast: () => document.getElementById('toast').textContent,
      label: () => document.getElementById('dataset-badge').textContent,
      counts: () => ({ papers: Number(nav()[0].split('/')[1]), citations: Number(nav()[2]), sites: Number(nav()[3]) }),
      main: () => Object.values(els).map((e) => e.innerHTML).join('\n'),
      importFile: async (name, text) => {
        const files = [{ name, text: async () => text }];
        await Promise.all(document.getElementById('file-dropzone').fire('drop', { preventDefault() {}, dataTransfer: { files } }));
      },
      submit: (id, fields) => body.fire('submit', { preventDefault() {}, target: { id, fields } }),
      note: (id, text) => {
        document.getElementById('syn-paper-id').value = id;
        document.getElementById('syn-claims').value = text;
        document.getElementById('form-synthesis').fire('submit', { preventDefault() {} });
      },
      reset: () => document.getElementById('btn-reset-local').fire('click', {}),
      backup: () => { document.getElementById('btn-open-export').fire('click', {}); return document.getElementById('export-preview').textContent; }
    };
  }

  const NEW_RIS = 'TY  - JOUR\nTI  - 가상 고분군 토기 편년\nAU  - 김가상\nPY  - 2021\nJO  - 가상고고학보\nER  - \n';
  const NEW_SITE = { siteName: '가상 유적', region: '가상도', latitude: '35.2', longitude: '128.9', period: '삼국', dateRange: '5세기 ~ 6세기', siteType: '고분' };
  const NEW_CITATION = { sourceId: 'a', targetId: 'b', relationType: 'cites', note: '' };
  const FAILED = /저장하지 못했습니다.*새로고침하면 사라지니 JSON으로/;

  await runTest('T_RESTORE', '가져온 논문을 새로고침·다시 열기 뒤에 복원', async () => {
    const store = {};
    const first = openApp(store, { mode: 'replace' });
    await first.importFile('가상.ris', NEW_RIS);
    assert.strictEqual(first.toast(), '총 1편의 연구자료를 가져왔습니다.');
    for (let i = 0; i < 2; i++) {
      const again = openApp(store);
      assert.strictEqual(again.counts().papers, 1);
      assert.ok(again.main().includes('가상 고분군 토기 편년'));
      assert.ok(again.label().includes('가상.ris'));
    }
    const more = openApp(store);
    await more.importFile('둘째.ris', NEW_RIS.replace('토기 편년', '석실 구조'));
    assert.strictEqual(openApp(store).counts().papers, 2);

    ['{', '{"papers":"x"}', '{"papers":[null]}', '[]'].forEach((broken) => {
      assert.ok(openApp({ prt_papers_v1: broken }).label().includes('합성 데이터'), broken);
    });
    const kept = Object.assign({}, store);
    openApp(kept, { confirm: false }).reset();
    assert.strictEqual(openApp(kept).counts().papers, 2);
    openApp(store).reset();
    assert.ok(openApp(store).label().includes('합성 데이터'));
  });

  await runTest('T_SAVE_FAIL', '논문·유적·인용·분석 기록 저장 실패 시 실패 알림', async () => {
    const backup = openApp({}).backup();
    for (const key of ['prt_papers_v1', 'prt_sites_v1', 'prt_citations_v1']) {
      const store = {};
      const before = openApp(store, { mode: 'replace' });
      await before.importFile('가상.ris', NEW_RIS);
      before.submit('form-add-site', NEW_SITE);
      const saved = Object.assign({}, store);
      const app = openApp(store, { mode: 'append', failKeys: [key], allow: saved[key] });
      await app.importFile('백업.json', backup);
      assert.ok(FAILED.test(app.toast()), key + ': ' + app.toast());
      assert.deepStrictEqual(store, saved, key + ': 일부만 저장됨');
    }
    const site = openApp({}, { failKeys: ['prt_sites_v1'] });
    site.submit('form-add-site', NEW_SITE);
    assert.ok(FAILED.test(site.toast()), site.toast());
    const cite = openApp({}, { failKeys: ['prt_citations_v1'] });
    cite.submit('form-add-citation', NEW_CITATION);
    assert.ok(FAILED.test(cite.toast()), cite.toast());
    const note = openApp({}, { failKeys: ['prt_synthesis_overrides_v1'] });
    note.note('a', '가상 주장');
    assert.ok(FAILED.test(note.toast()), note.toast());

    const fine = openApp({});
    fine.submit('form-add-site', NEW_SITE);
    assert.strictEqual(fine.toast(), '유적 좌표 데이터를 추가했습니다.');
    fine.submit('form-add-citation', NEW_CITATION);
    assert.strictEqual(fine.toast(), '상호 참조 관계를 추가했습니다.');
  });

  await runTest('T_BACKUP', '화면에서 JSON 백업 내보내기·가져오기·다시 열기 왕복', async () => {
    const source = openApp({});
    source.submit('form-add-site', NEW_SITE);
    source.submit('form-add-citation', NEW_CITATION);
    const backup = source.backup();
    const store = {};
    const target = openApp(store, { mode: 'replace' });
    await target.importFile('백업.json', backup);
    assert.deepStrictEqual(target.counts(), source.counts());
    const reopened = openApp(store);
    assert.deepStrictEqual(reopened.counts(), source.counts());
    const plain = (text) => { const d = JSON.parse(text); return [d.papers, d.sites, d.citations].map((x) => JSON.stringify(x)); };
    assert.deepStrictEqual(plain(reopened.backup()), plain(target.backup()));
  });

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log('\n----------------------------------------');
  console.log(`Total: ${results.length} | Passed: ${passed} | Failed: ${failed}`);
  console.log('----------------------------------------');
  if (failed > 0) process.exit(1);
}

main();
