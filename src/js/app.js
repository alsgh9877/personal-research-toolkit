/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * UI Controller & Local State Manager
 * Zero external network calls, zero auto-delete, private local-only execution.
 */
(function () {
  'use strict';

  const STORAGE_SYNTHESIS = 'prt_synthesis_overrides_v1';
  const STORAGE_CITATIONS = 'prt_citations_v1';
  const STORAGE_SITES = 'prt_sites_v1';
  const STORAGE_PAPERS = 'prt_papers_v1';
  const SAVE_FAILED = '브라우저에 저장하지 못했습니다. 새로고침하면 사라지니 JSON으로 내보내 두세요.';

  const { BibParsers, BibDedup, ResearchEngine, SampleData } = window.PRT;

  const state = {
    activeTab: 'bibliography', // bibliography | duplicates | citations | sites | matrix
    rawPapers: [],
    showingSample: false,
    papers: [],
    duplicateGroups: [],
    reviewPairs: [],
    dupStats: { totalRecords: 0, uniquePaperCount: 0, duplicateGroupCount: 0, duplicateRecordCount: 0 },
    synthesisOverrides: loadJsonStorage(STORAGE_SYNTHESIS, {}),
    citations: loadJsonStorage(STORAGE_CITATIONS, null) || JSON.parse(JSON.stringify(SampleData.SAMPLE_CITATIONS)),
    sites: loadJsonStorage(STORAGE_SITES, null) || JSON.parse(JSON.stringify(SampleData.SAMPLE_SITES)),
    datasetLabel: '합성 데이터 (CSV+RIS+BibTeX+CSL-JSON)',
    matrixTopic: 'ALL',
    siteRegionFilter: 'ALL',
    sitePeriodFilter: 'ALL',
    exportKind: 'paios',
    filters: {
      query: '',
      topic: 'ALL',
      region: 'ALL',
      journal: 'ALL',
      period: 'ALL',
      author: 'ALL',
      yearFrom: '',
      yearTo: '',
      duplicateFilter: 'ALL',
      sortBy: 'year_desc'
    }
  };

  function loadJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  // entries: [[key, value], ...]. 하나라도 실패하면 이미 쓴 값까지 이전으로 되돌리고 false를 돌려준다.
  function saveJsonStorage(entries) {
    const before = [];
    try {
      entries.forEach(function (entry) {
        before.push([entry[0], localStorage.getItem(entry[0])]);
        localStorage.setItem(entry[0], JSON.stringify(entry[1]));
      });
      return true;
    } catch (e) {
      try {
        before.forEach(function (entry) { localStorage.removeItem(entry[0]); });
        before.forEach(function (entry) { if (entry[1] !== null) localStorage.setItem(entry[0], entry[1]); });
      } catch (ignored) {}
      return false;
    }
  }

  function loadSavedPapers() {
    const saved = loadJsonStorage(STORAGE_PAPERS, null);
    const valid = saved && Array.isArray(saved.papers) && saved.papers.length &&
      saved.papers.every(function (p) { return p && typeof p === 'object' && p.id; });
    return valid ? saved : null;
  }

  function restorePapers() {
    const saved = loadSavedPapers();
    if (!saved) return false;
    state.rawPapers = saved.papers;
    state.datasetLabel = String(saved.label || '로컬 가져온 파일');
    state.showingSample = false;
    recompute();
    renderAll();
    toast('저장해 둔 연구자료 ' + saved.papers.length + '편을 다시 불러왔습니다.');
    return true;
  }

  function esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(msg, failed) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, failed ? 8000 : 2500);
  }

  function recompute() {
    const withOverrides = state.rawPapers.map(function (p) {
      const ov = state.synthesisOverrides[p.id];
      if (!ov) return p;
      return Object.assign({}, p, {
        synthesis: Object.assign({}, p.synthesis, ov)
      });
    });

    const dedup = BibDedup.detectDuplicates(withOverrides);
    state.papers = dedup.papers;
    state.duplicateGroups = dedup.duplicateGroups;
    state.reviewPairs = dedup.reviewPairs;
    state.dupStats = dedup.stats;

    const badge = document.getElementById('dataset-badge');
    if (badge) badge.textContent = state.datasetLabel;
  }

  function loadSample(kind) {
    let papers = [];
    if (kind === 'csv') {
      papers = BibParsers.parseCsv(SampleData.SAMPLE_CSV, 'research_sample.csv').papers;
      state.datasetLabel = '합성 데이터 (CSV)';
    } else if (kind === 'ris') {
      papers = BibParsers.parseRis(SampleData.SAMPLE_RIS, 'research_sample.ris').papers;
      state.datasetLabel = '합성 데이터 (RIS)';
    } else if (kind === 'bib') {
      papers = BibParsers.parseBibtex(SampleData.SAMPLE_BIBTEX, 'research_sample.bib').papers;
      state.datasetLabel = '합성 데이터 (BibTeX)';
    } else if (kind === 'json') {
      papers = BibParsers.parseJson(SampleData.SAMPLE_CSL_JSON, 'research_sample.json').papers;
      state.datasetLabel = '합성 데이터 (Zotero CSL-JSON)';
    } else {
      papers = []
        .concat(BibParsers.parseCsv(SampleData.SAMPLE_CSV, 'research_sample.csv').papers)
        .concat(BibParsers.parseRis(SampleData.SAMPLE_RIS, 'research_sample.ris').papers)
        .concat(BibParsers.parseBibtex(SampleData.SAMPLE_BIBTEX, 'research_sample.bib').papers)
        .concat(BibParsers.parseJson(SampleData.SAMPLE_CSL_JSON, 'research_sample.json').papers);
      state.datasetLabel = '합성 데이터 (CSV+RIS+BibTeX+CSL-JSON)';
    }
    state.rawPapers = papers;
    state.showingSample = true;
    recompute();
    renderAll();
    toast(state.datasetLabel + ' ' + papers.length + '건을 불러왔습니다.');
  }

  async function handleFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const modeRadio = document.querySelector('input[name="import-mode"]:checked');
    const appendMode = !modeRadio || modeRadio.value === 'append';

    let importedPapers = [];
    let importedSites = [];
    let importedCitations = [];
    const logs = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const lower = file.name.toLowerCase();
      try {
        let res;
        if (lower.endsWith('.xlsx')) {
          const buf = await file.arrayBuffer();
          res = await BibParsers.parseXlsx(buf, file.name);
        } else {
          const text = await file.text();
          if (lower.endsWith('.ris')) res = BibParsers.parseRis(text, file.name);
          else if (lower.endsWith('.bib')) res = BibParsers.parseBibtex(text, file.name);
          else if (lower.endsWith('.json')) res = BibParsers.parseJson(text, file.name);
          else res = BibParsers.parseCsv(text, file.name);
        }
        importedPapers = importedPapers.concat(res.papers || []);
        if (res.sites && res.sites.length) importedSites = importedSites.concat(res.sites);
        if (res.citations && res.citations.length) importedCitations = importedCitations.concat(res.citations);
        logs.push('<strong>' + esc(file.name) + '</strong> (' + esc(res.format) + '): ' + (res.papers ? res.papers.length : 0) + '편' +
          (res.warnings && res.warnings.length ? ' — ' + esc(res.warnings.join(' / ')) : ''));
      } catch (err) {
        logs.push('<strong>' + esc(file.name) + '</strong> 오류: ' + esc(err.message));
      }
    }

    if (importedPapers.length) {
      // 샘플을 보는 중에 추가하면 저장해 둔 자료 뒤에 붙인다. 화면의 샘플로 저장분을 덮지 않는다.
      const saved = state.showingSample ? loadSavedPapers() : null;
      const base = saved ? saved.papers : state.rawPapers;
      state.rawPapers = appendMode ? base.concat(importedPapers) : importedPapers;
      state.showingSample = false;
      if (importedSites.length) {
        state.sites = appendMode ? state.sites.concat(importedSites) : importedSites;
      }
      if (importedCitations.length) {
        state.citations = appendMode ? state.citations.concat(importedCitations) : importedCitations;
      }
      state.datasetLabel = '로컬 가져온 파일 (' + files.map(function (f) { return f.name; }).join(', ') + ')';
      const entries = [[STORAGE_PAPERS, { label: state.datasetLabel, papers: state.rawPapers }]];
      if (importedSites.length) entries.push([STORAGE_SITES, state.sites]);
      if (importedCitations.length) entries.push([STORAGE_CITATIONS, state.citations]);
      const ok = saveJsonStorage(entries);
      recompute();
      renderAll();
      if (ok) toast('총 ' + importedPapers.length + '편의 연구자료를 가져왔습니다.');
      else {
        logs.push('<strong>저장 실패</strong>: ' + esc(SAVE_FAILED));
        toast('가져온 자료를 ' + SAVE_FAILED, true);
      }
    }

    const logEl = document.getElementById('import-log');
    if (logEl) logEl.innerHTML = logs.map(function (l) { return '<div>• ' + l + '</div>'; }).join('');
  }

  function renderNav() {
    const tabs = [
      { id: 'bibliography', label: '문헌 탐색·비평', badge: state.dupStats.uniquePaperCount + '/' + state.papers.length },
      { id: 'duplicates', label: '서지 중복 탐지', badge: state.dupStats.duplicateGroupCount },
      { id: 'citations', label: '인용·상호참조', badge: state.citations.length },
      { id: 'sites', label: '유적·좌표·QGIS', badge: state.sites.length },
      { id: 'matrix', label: '문헌 검토 매트릭스', badge: '표' }
    ];
    const html = tabs.map(function (t) {
      return '<button type="button" class="nav-btn ' + (state.activeTab === t.id ? 'active' : '') + '" data-tab="' + t.id + '">' +
        '<span>' + esc(t.label) + '</span><span class="nav-badge">' + esc(t.badge) + '</span></button>';
    }).join('');
    document.getElementById('desktop-nav').innerHTML = html;
    document.getElementById('mobile-nav').innerHTML = html;
  }

  function renderKpis() {
    const topics = new Set(state.papers.filter(function (p) { return !p.isDuplicate; }).map(function (p) { return p.topic; }));
    return (
      '<section class="kpi-grid">' +
        '<div class="kpi-card"><div class="kpi-label">고유 문헌 / 전체 레코드</div><div class="kpi-value">' + state.dupStats.uniquePaperCount + ' / ' + state.papers.length + '</div><div class="kpi-sub">원본 보존 · 비파괴 중복 탐지</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">서지 중복 그룹</div><div class="kpi-value">' + state.dupStats.duplicateGroupCount + '그룹</div><div class="kpi-sub">중복 레코드 ' + state.dupStats.duplicateRecordCount + '건 식별</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">인용·상호참조 관계</div><div class="kpi-value">' + state.citations.length + '건</div><div class="kpi-sub">연구 주제 ' + topics.size + '개 분류</div></div>' +
        '<div class="kpi-card"><div class="kpi-label">유적·좌표 데이터</div><div class="kpi-value">' + state.sites.length + '개 유적</div><div class="kpi-sub">EPSG:4326 · QGIS 즉시 호환</div></div>' +
      '</section>'
    );
  }

  function renderBibliographyTab() {
    const uniqueVals = function (getter) {
      return Array.from(new Set(state.papers.map(getter).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    };
    const topics = uniqueVals(function (p) { return p.topic; });
    const regions = uniqueVals(function (p) { return p.region; });
    const journals = uniqueVals(function (p) { return p.journal; });
    const periods = uniqueVals(function (p) { return p.period; });
    const authors = Array.from(new Set(state.papers.reduce(function (a, p) { return a.concat(p.authors || []); }, []))).sort(function (a, b) { return a.localeCompare(b, 'ko'); });

    const filtered = ResearchEngine.filterPapers(state.papers, state.filters);
    const graph = ResearchEngine.analyzeCitationGraph(state.papers, state.citations);

    const toolbar =
      '<section class="toolbar">' +
        '<div class="toolbar-row">' +
          '<input type="search" id="f-query" class="input search-input" placeholder="제목, 저자, 학술지, 유적명, DOI, 주장·근거·방법 검색..." value="' + esc(state.filters.query) + '">' +
          '<select id="f-topic" class="select"><option value="ALL">모든 주제</option>' + topics.map(function (v) { return '<option value="' + esc(v) + '"' + (state.filters.topic === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
          '<select id="f-region" class="select"><option value="ALL">모든 지역</option>' + regions.map(function (v) { return '<option value="' + esc(v) + '"' + (state.filters.region === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
          '<select id="f-period" class="select"><option value="ALL">모든 편년</option>' + periods.map(function (v) { return '<option value="' + esc(v) + '"' + (state.filters.period === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
        '</div>' +
        '<div class="toolbar-row">' +
          '<select id="f-author" class="select"><option value="ALL">모든 저자</option>' + authors.map(function (v) { return '<option value="' + esc(v) + '"' + (state.filters.author === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
          '<select id="f-journal" class="select"><option value="ALL">모든 학술지</option>' + journals.map(function (v) { return '<option value="' + esc(v) + '"' + (state.filters.journal === v ? ' selected' : '') + '>' + esc(v) + '</option>'; }).join('') + '</select>' +
          '<input type="number" id="f-year-from" class="input" style="width:92px;" placeholder="시작연도" value="' + esc(state.filters.yearFrom) + '">' +
          '<input type="number" id="f-year-to" class="input" style="width:92px;" placeholder="종료연도" value="' + esc(state.filters.yearTo) + '">' +
          '<select id="f-dup" class="select">' +
            '<option value="ALL"' + (state.filters.duplicateFilter === 'ALL' ? ' selected' : '') + '>중복 포함 전체</option>' +
            '<option value="unique_only"' + (state.filters.duplicateFilter === 'unique_only' ? ' selected' : '') + '>고유 문헌만</option>' +
            '<option value="duplicates_only"' + (state.filters.duplicateFilter === 'duplicates_only' ? ' selected' : '') + '>중복 그룹만</option>' +
          '</select>' +
          '<select id="f-sort" class="select">' +
            '<option value="year_desc"' + (state.filters.sortBy === 'year_desc' ? ' selected' : '') + '>최신 연도순</option>' +
            '<option value="year_asc"' + (state.filters.sortBy === 'year_asc' ? ' selected' : '') + '>오래된 연도순</option>' +
            '<option value="author"' + (state.filters.sortBy === 'author' ? ' selected' : '') + '>저자 가나다순</option>' +
            '<option value="title"' + (state.filters.sortBy === 'title' ? ' selected' : '') + '>제목 가나다순</option>' +
          '</select>' +
          '<button type="button" class="btn btn-sm" id="btn-clear-filters">초기화</button>' +
        '</div>' +
      '</section>';

    const list = filtered.length
      ? '<div class="paper-list">' + filtered.map(function (p) {
          const outCnt = (graph.outgoing[p.id] || []).length;
          const inCnt = (graph.incoming[p.id] || []).length;
          return (
            '<article class="paper-card ' + (p.isDuplicate ? 'is-duplicate' : '') + '">' +
              '<div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap;">' +
                '<div>' +
                  '<h3 class="paper-title">' + esc(p.title) + '</h3>' +
                  '<div class="paper-meta">' +
                    '<strong>' + esc((p.authors || []).join(', ') || '저자미상') + '</strong>' +
                    '<span>(' + esc(p.year || '연도미상') + ')</span>' +
                    '<span>· ' + esc(p.journal || '출판처 미상') + (p.volume ? ' ' + esc(p.volume) + '권' : '') + (p.pages ? ' pp.' + esc(p.pages) : '') + '</span>' +
                    (p.doi ? '<span>· DOI: <code>' + esc(p.doi) + '</code></span>' : '') +
                  '</div>' +
                '</div>' +
                '<div style="display:flex; gap:5px; flex-wrap:wrap; align-items:flex-start;">' +
                  '<span class="badge badge-topic">' + esc(p.topic) + '</span>' +
                  (p.region ? '<span class="badge">' + esc(p.region) + '</span>' : '') +
                  (p.period ? '<span class="badge badge-period">' + esc(p.period) + '</span>' : '') +
                  (p.isDuplicate ? '<span class="badge badge-dup">중복 레코드</span>' : (p.duplicateGroupId ? '<span class="badge badge-dup">대표 (' + p.duplicateCount + '중복)</span>' : '')) +
                '</div>' +
              '</div>' +
              '<div class="paper-meta">' +
                '<span>출처: ' + esc((p.provenance && p.provenance.sourceFormat || '').toUpperCase()) + '</span>' +
                (p.siteNames && p.siteNames.length ? '<span>· 관련 유적: <strong>' + esc(p.siteNames.join(', ')) + '</strong></span>' : '') +
                '<span>· 참조(나감 ' + outCnt + ' / 피인용 ' + inCnt + ')</span>' +
              '</div>' +
              '<div class="synthesis-grid">' +
                '<div class="syn-item"><strong>핵심 주장</strong>' + esc((p.synthesis && p.synthesis.claims) || '(미기록)') + '</div>' +
                '<div class="syn-item"><strong>근거</strong>' + esc((p.synthesis && p.synthesis.evidence) || '(미기록)') + '</div>' +
                '<div class="syn-item"><strong>연구 방법</strong>' + esc((p.synthesis && p.synthesis.methods) || '(미기록)') + '</div>' +
                '<div class="syn-item"><strong>한계</strong>' + esc((p.synthesis && p.synthesis.limitations) || '(미기록)') + '</div>' +
              '</div>' +
              '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">' +
                '<div class="paper-meta">' + (p.keywords || []).map(function (k) { return '<span class="badge">#' + esc(k) + '</span>'; }).join('') + '</div>' +
                '<button type="button" class="btn btn-sm" data-edit-syn="' + esc(p.id) + '">주장·근거·방법·한계 편집</button>' +
              '</div>' +
            '</article>'
          );
        }).join('') + '</div>'
      : '<div class="empty-state">조건에 맞는 연구자료가 없습니다.</div>';

    return renderKpis() + toolbar + '<div style="margin-bottom:8px; font-size:12.5px; color:var(--text-subtle);">검색 결과: <strong>' + filtered.length + '건</strong></div>' + list;
  }

  function renderDuplicatesTab() {
    const intro =
      '<section class="panel" style="margin-bottom:14px;">' +
        '<h2 style="margin:0 0 6px; font-size:16.5px;">서지정보 중복 탐지 리포트</h2>' +
        '<p style="margin:0; font-size:13px; color:var(--text-muted);">DOI, 제목, 저자, 연도를 함께 보고 중복을 탐지합니다. 비슷하지만 DOI나 연도가 다른 문헌은 합치지 않고 확인 필요로 보여 줍니다. 원본 레코드는 자동 삭제하지 않습니다.</p>' +
      '</section>';

    const review = !state.reviewPairs.length ? '' :
      '<section class="panel" style="margin-bottom:12px;">' +
        '<div style="margin-bottom:8px;"><span class="badge">확인 필요 ' + state.reviewPairs.length + '쌍</span> 합치지 않았습니다. 같은 문헌인지 직접 확인하세요.</div>' +
        state.reviewPairs.map(function (r) {
          return '<div style="padding:8px 10px; border-radius:8px; background:var(--surface-alt); margin-bottom:6px; font-size:12.5px;">' +
            '<strong>' + esc(r.reason) + '</strong><br>' +
            r.members.map(function (m) {
              return esc(m.title) + ' · ' + esc((m.authors || []).join(', ') || '-') + ' (' + esc(m.year || '-') + ') · DOI: ' + esc(m.doi || '-');
            }).join('<br>') +
          '</div>';
        }).join('') +
      '</section>';

    if (!state.duplicateGroups.length) {
      return renderKpis() + intro + review + '<div class="empty-state">탐지된 서지 중복 그룹이 없습니다.</div>';
    }

    const cards = state.duplicateGroups.map(function (g) {
      return (
        '<section class="panel" style="margin-bottom:12px;">' +
          '<div style="margin-bottom:8px;"><span class="badge badge-dup">' + g.count + '건 중복</span> <strong>' + esc(g.primaryTitle) + '</strong> <span style="font-size:12px; color:var(--text-subtle);">(' + esc(g.reason) + ')</span></div>' +
          '<div style="font-size:12.5px; margin-bottom:8px;"><strong>병합 추천 키워드:</strong> ' + (g.mergedKeywords.map(function (k) { return '<span class="badge">#' + esc(k) + '</span>'; }).join(' ') || '-') + '</div>' +
          g.members.map(function (m, idx) {
            return '<div style="padding:8px 10px; border-radius:8px; background:var(--surface-alt); margin-bottom:6px; font-size:12.5px;">' +
              '<strong>' + (idx === 0 ? '[대표] ' : '[중복 #' + idx + '] ') + esc(m.title) + '</strong><br>' +
              esc((m.authors || []).join(', ')) + ' (' + esc(m.year || '-') + ') · ' + esc(m.journal || '-') + ' · DOI: ' + esc(m.doi || '-') + ' · 출처: ' + esc(m.sourceFormat.toUpperCase()) +
            '</div>';
          }).join('') +
        '</section>'
      );
    }).join('');

    return renderKpis() + intro + review + cards;
  }

  function renderCitationsTab() {
    const uniquePapers = state.papers.filter(function (p) { return !p.isDuplicate; });
    const graph = ResearchEngine.analyzeCitationGraph(state.papers, state.citations);

    const options = uniquePapers.map(function (p) {
      return '<option value="' + esc(p.id) + '">' + esc((p.authors[0] || '') + ' (' + (p.year || '-') + ') — ' + p.title.slice(0, 38)) + '</option>';
    }).join('');

    const relOptions = Object.keys(ResearchEngine.RELATION_LABELS).map(function (k) {
      return '<option value="' + k + '">' + esc(ResearchEngine.RELATION_LABELS[k]) + '</option>';
    }).join('');

    const form =
      '<section class="panel" style="margin-bottom:14px;">' +
        '<h2 style="margin:0 0 8px; font-size:16.5px;">연구자료 간 상호 참조 · 인용 관계 추가</h2>' +
        '<form id="form-add-citation">' +
          '<div class="form-grid">' +
            '<div class="form-field"><label>기준 논문 (인용하는 자료)</label><select class="select" name="sourceId" required>' + options + '</select></div>' +
            '<div class="form-field"><label>대상 논문 (인용되는 자료)</label><select class="select" name="targetId" required>' + options + '</select></div>' +
            '<div class="form-field"><label>관계 유형</label><select class="select" name="relationType">' + relOptions + '</select></div>' +
            '<div class="form-field"><label>메모 (인용 맥락·쟁점)</label><input class="input" name="note" placeholder="예: 층위 편년 해석 반론 또는 GIS 파라미터 인용"></div>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-sm" style="margin-top:10px;">관계 추가</button>' +
        '</form>' +
      '</section>';

    const edgesTable =
      '<section class="data-table-wrap" style="margin-bottom:14px;">' +
        '<table class="data-table"><thead><tr><th>기준 논문</th><th>관계</th><th>대상 논문</th><th>메모</th></tr></thead><tbody>' +
        graph.resolvedEdges.map(function (e) {
          return '<tr><td><strong>' + esc(e.sourceTitle) + '</strong></td><td><span class="badge badge-period">' + esc(e.relationLabel) + '</span></td><td>' + esc(e.targetTitle) + '</td><td>' + esc(e.note || '-') + '</td></tr>';
        }).join('') +
        '</tbody></table>' +
      '</section>';

    const hubs =
      '<section class="panel">' +
        '<h3 style="margin:0 0 8px; font-size:14.5px;">핵심 연결 문헌 (피인용 · 상호참조 빈도순)</h3>' +
        graph.rankedHubs.slice(0, 6).map(function (h) {
          return '<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed var(--border); font-size:13px;">' +
            '<span><strong>' + esc(h.title) + '</strong> (' + esc((h.authors || [])[0] || '') + ', ' + esc(h.year || '-') + ')</span>' +
            '<span class="badge">피인용 ' + h.inDegree + ' · 참조 ' + h.outDegree + '</span>' +
          '</div>';
        }).join('') +
      '</section>';

    return renderKpis() + form + edgesTable + hubs;
  }

  function renderSitesTab() {
    const regions = Array.from(new Set(state.sites.map(function (s) { return s.region; }).filter(Boolean))).sort();
    const periods = Array.from(new Set(state.sites.map(function (s) { return s.period; }).filter(Boolean))).sort();
    const filteredSites = state.sites.filter(function (s) {
      if (state.siteRegionFilter !== 'ALL' && s.region !== state.siteRegionFilter) return false;
      if (state.sitePeriodFilter !== 'ALL' && s.period !== state.sitePeriodFilter) return false;
      return true;
    });

    const header =
      '<section class="panel" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
        '<div>' +
          '<h2 style="margin:0 0 4px; font-size:16.5px;">유적명 · 지역 · 좌표(EPSG:4326) · 편년 데이터 관리</h2>' +
          '<p style="margin:0; font-size:13px; color:var(--text-muted);">QGIS의 <code>Delimited Text Layer (CSV)</code> 또는 <code>Vector Layer (GeoJSON)</code>로 즉시 불러올 수 있습니다.</p>' +
        '</div>' +
        '<div style="display:flex; gap:8px; flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-accent btn-sm" id="btn-dl-qgis-geojson">QGIS GeoJSON 다운로드</button>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-dl-qgis-csv">QGIS CSV 다운로드</button>' +
        '</div>' +
      '</section>';

    const addForm =
      '<section class="panel" style="margin-bottom:14px;">' +
        '<h3 style="margin:0 0 8px; font-size:14.5px;">새 유적 좌표·편년 추가 (EPSG:4326)</h3>' +
        '<form id="form-add-site">' +
          '<div class="form-grid">' +
            '<div class="form-field"><label>유적명</label><input class="input" name="siteName" placeholder="예: 예시리 고분군 (합성)" required></div>' +
            '<div class="form-field"><label>지역 권역</label><input class="input" name="region" placeholder="예: 충청권, 영남권" required></div>' +
            '<div class="form-field"><label>위도 (Latitude, -90~90)</label><input class="input" name="latitude" type="number" step="any" placeholder="36.5000" required></div>' +
            '<div class="form-field"><label>경도 (Longitude, -180~180)</label><input class="input" name="longitude" type="number" step="any" placeholder="127.5000" required></div>' +
            '<div class="form-field"><label>편년/시대</label><input class="input" name="period" placeholder="예: 청동기, 삼국시대, 조선시대" required></div>' +
            '<div class="form-field"><label>절대연대 범위</label><input class="input" name="dateRange" placeholder="예: BCE 900 ~ BCE 500"></div>' +
            '<div class="form-field"><label>유적 성격</label><input class="input" name="siteType" placeholder="예: 취락, 산성, 고분군, 요지, 패총"></div>' +
            '<div class="form-field"><label>비고</label><input class="input" name="notes" placeholder="지형·입지·발굴 메모"></div>' +
          '</div>' +
          '<button type="submit" class="btn btn-primary btn-sm" style="margin-top:10px;">유적 추가</button>' +
        '</form>' +
      '</section>';

    const filterRow =
      '<div class="toolbar-row" style="margin-bottom:10px;">' +
        '<select id="site-f-region" class="select"><option value="ALL">모든 지역</option>' + regions.map(function (r) { return '<option value="' + esc(r) + '"' + (state.siteRegionFilter === r ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select>' +
        '<select id="site-f-period" class="select"><option value="ALL">모든 편년</option>' + periods.map(function (p) { return '<option value="' + esc(p) + '"' + (state.sitePeriodFilter === p ? ' selected' : '') + '>' + esc(p) + '</option>'; }).join('') + '</select>' +
      '</div>';

    const table =
      '<div class="data-table-wrap"><table class="data-table"><thead><tr><th>유적 ID</th><th>유적명</th><th>지역</th><th>편년 / 연대</th><th>유형</th><th>좌표 (Lat, Lon)</th><th>비고</th></tr></thead><tbody>' +
      filteredSites.map(function (s) {
        return '<tr><td><code>' + esc(s.siteId) + '</code></td><td><strong>' + esc(s.siteName) + '</strong></td><td>' + esc(s.region) + '</td><td><span class="badge badge-period">' + esc(s.period) + '</span><br><span style="font-size:11.5px; color:var(--text-subtle);">' + esc(s.dateRange || '') + '</span></td><td>' + esc(s.siteType || '-') + '</td><td><code>' + esc(s.latitude) + ', ' + esc(s.longitude) + '</code></td><td>' + esc(s.notes || '-') + '</td></tr>';
      }).join('') +
      '</tbody></table></div>';

    return renderKpis() + header + addForm + filterRow + table;
  }

  function renderMatrixTab() {
    const topics = Array.from(new Set(state.papers.filter(function (p) { return !p.isDuplicate; }).map(function (p) { return p.topic; }))).sort();
    const matrix = ResearchEngine.generateLiteratureMatrix(state.papers, state.matrixTopic);

    const header =
      '<section class="panel" style="margin-bottom:14px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
        '<div>' +
          '<h2 style="margin:0 0 4px; font-size:16.5px;">연구 주제별 문헌 검토 매트릭스 (' + matrix.totalPapers + '편)</h2>' +
          '<p style="margin:0; font-size:13px; color:var(--text-muted);">주제별로 각 논문의 핵심 주장·근거·연구 방법·한계와 유적·편년을 한눈에 비교합니다.</p>' +
        '</div>' +
        '<div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">' +
          '<select id="matrix-topic-select" class="select"><option value="ALL">전체 연구 주제</option>' +
            topics.map(function (t) { return '<option value="' + esc(t) + '"' + (state.matrixTopic === t ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join('') +
          '</select>' +
          '<button type="button" class="btn btn-primary btn-sm" id="btn-dl-matrix-md">마크다운 (.md)</button>' +
          '<button type="button" class="btn btn-sm" id="btn-dl-matrix-csv">CSV (.csv)</button>' +
        '</div>' +
      '</section>';

    const blocks = matrix.topics.map(function (topic) {
      const rows = matrix.grouped[topic];
      return (
        '<h3 style="margin:14px 0 8px; font-size:15px;">주제: ' + esc(topic) + ' (' + rows.length + '편)</h3>' +
        '<div class="data-table-wrap"><table class="data-table"><thead><tr><th>저자(연도)</th><th>논문·학술지</th><th>지역·편년·유적</th><th>핵심 주장</th><th>근거</th><th>연구 방법</th><th>한계</th></tr></thead><tbody>' +
        rows.map(function (r) {
          return '<tr><td><strong>' + esc(r.citationShort) + '</strong></td><td>' + esc(r.title) + '<br><span style="font-size:11.5px; color:var(--text-subtle);">' + esc(r.journal) + '</span></td><td>' + esc(r.region) + ' · ' + esc(r.period) + '<br><span style="font-size:11.5px;">' + esc(r.siteNames) + '</span></td><td>' + esc(r.claims) + '</td><td>' + esc(r.evidence) + '</td><td>' + esc(r.methods) + '</td><td>' + esc(r.limitations) + '</td></tr>';
        }).join('') +
        '</tbody></table></div>'
      );
    }).join('');

    return header + blocks;
  }

  function renderMain() {
    const main = document.getElementById('main-content');
    if (state.activeTab === 'bibliography') main.innerHTML = renderBibliographyTab();
    else if (state.activeTab === 'duplicates') main.innerHTML = renderDuplicatesTab();
    else if (state.activeTab === 'citations') main.innerHTML = renderCitationsTab();
    else if (state.activeTab === 'sites') main.innerHTML = renderSitesTab();
    else if (state.activeTab === 'matrix') main.innerHTML = renderMatrixTab();
  }

  function renderAll() {
    renderNav();
    renderMain();
  }

  function buildExportOutput(kind) {
    if (kind === 'csl') {
      return {
        filename: 'zotero-csl-export.json',
        mime: 'application/json;charset=utf-8',
        text: JSON.stringify(ResearchEngine.exportZoteroCslJson(state.papers), null, 2)
      };
    }
    if (kind === 'ris') {
      return {
        filename: 'zotero-research-export.ris',
        mime: 'application/x-research-info-systems;charset=utf-8',
        text: ResearchEngine.exportRis(state.papers)
      };
    }
    if (kind === 'bib') {
      return {
        filename: 'research-export.bib',
        mime: 'application/x-bibtex;charset=utf-8',
        text: ResearchEngine.exportBibtex(state.papers)
      };
    }
    if (kind === 'qgis_geojson') {
      return {
        filename: 'qgis-archaeological-sites.geojson',
        mime: 'application/geo+json;charset=utf-8',
        text: JSON.stringify(ResearchEngine.exportQgisGeoJson(state.sites, state.papers), null, 2)
      };
    }
    if (kind === 'qgis_csv') {
      return {
        filename: 'qgis-archaeological-sites.csv',
        mime: 'text/csv;charset=utf-8',
        text: ResearchEngine.exportQgisCsv(state.sites, state.papers)
      };
    }
    const payload = ResearchEngine.buildPersonalAiOsResearchExport({
      papers: state.papers,
      sites: state.sites,
      citations: state.citations,
      duplicateGroups: state.duplicateGroups,
      referenceDate: SampleData.DEFAULT_REFERENCE_DATE
    });
    return {
      filename: 'personal-ai-os-research-v1.json',
      mime: 'application/json;charset=utf-8',
      text: JSON.stringify(payload, null, 2)
    };
  }

  function triggerDownload(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function refreshExportModal() {
    const out = buildExportOutput(state.exportKind);
    document.getElementById('export-preview').textContent = out.text;
    document.querySelectorAll('[data-export-kind]').forEach(function (b) {
      b.classList.toggle('btn-primary', b.getAttribute('data-export-kind') === state.exportKind);
    });
  }

  function bindEvents() {
    document.getElementById('btn-toggle-theme').addEventListener('click', function () {
      const cur = document.documentElement.getAttribute('data-theme') || 'light';
      document.documentElement.setAttribute('data-theme', cur === 'dark' ? 'light' : 'dark');
    });

    document.getElementById('btn-open-import').addEventListener('click', function () {
      document.getElementById('modal-import').classList.add('open');
    });

    document.getElementById('btn-open-export').addEventListener('click', function () {
      refreshExportModal();
      document.getElementById('modal-export').classList.add('open');
    });

    document.querySelectorAll('[data-close-modal]').forEach(function (b) {
      b.addEventListener('click', function () {
        document.getElementById(b.getAttribute('data-close-modal')).classList.remove('open');
      });
    });

    document.querySelectorAll('[data-export-kind]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.exportKind = b.getAttribute('data-export-kind');
        refreshExportModal();
      });
    });

    document.getElementById('btn-download-export').addEventListener('click', function () {
      const out = buildExportOutput(state.exportKind);
      triggerDownload(out.filename, out.text, out.mime);
      toast(out.filename + ' 파일을 다운로드했습니다.');
    });

    document.getElementById('btn-copy-export').addEventListener('click', function () {
      const out = buildExportOutput(state.exportKind);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(out.text).then(function () { toast('클립보드에 복사했습니다.'); });
      }
    });

    const dz = document.getElementById('file-dropzone');
    const fi = document.getElementById('file-input');
    dz.addEventListener('click', function () { fi.click(); });
    dz.addEventListener('dragover', function (e) { e.preventDefault(); dz.classList.add('dragover'); });
    dz.addEventListener('dragleave', function () { dz.classList.remove('dragover'); });
    dz.addEventListener('drop', function (e) { e.preventDefault(); dz.classList.remove('dragover'); handleFiles(e.dataTransfer.files); });
    fi.addEventListener('change', function () { handleFiles(fi.files); fi.value = ''; });

    document.querySelectorAll('[data-sample]').forEach(function (b) {
      b.addEventListener('click', function () { loadSample(b.getAttribute('data-sample')); });
    });

    document.getElementById('btn-reset-local').addEventListener('click', function () {
      if (!window.confirm('가져온 논문, 분석 기록, 인용 관계, 유적을 이 브라우저에서 모두 지우고 샘플로 되돌릴까요?')) return;
      try {
        [STORAGE_PAPERS, STORAGE_SYNTHESIS, STORAGE_CITATIONS, STORAGE_SITES].forEach(function (key) { localStorage.removeItem(key); });
      } catch (e) {
        toast('브라우저 저장 공간에 접근하지 못해 초기화하지 못했습니다.', true);
        return;
      }
      state.synthesisOverrides = {};
      state.citations = JSON.parse(JSON.stringify(SampleData.SAMPLE_CITATIONS));
      state.sites = JSON.parse(JSON.stringify(SampleData.SAMPLE_SITES));
      loadSample('all');
      toast('로컬 편집 상태를 초기화했습니다.');
    });

    document.getElementById('form-synthesis').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('syn-paper-id').value;
      state.synthesisOverrides[id] = {
        claims: document.getElementById('syn-claims').value.trim(),
        evidence: document.getElementById('syn-evidence').value.trim(),
        methods: document.getElementById('syn-methods').value.trim(),
        limitations: document.getElementById('syn-limitations').value.trim()
      };
      const ok = saveJsonStorage([[STORAGE_SYNTHESIS, state.synthesisOverrides]]);
      document.getElementById('modal-synthesis').classList.remove('open');
      recompute();
      renderAll();
      if (ok) toast('논문 핵심 분석 기록을 로컬에 저장했습니다.');
      else toast('분석 기록을 ' + SAVE_FAILED, true);
    });

    document.body.addEventListener('click', function (e) {
      const tabBtn = e.target.closest('[data-tab]');
      if (tabBtn) { state.activeTab = tabBtn.getAttribute('data-tab'); renderAll(); return; }

      const editSyn = e.target.closest('[data-edit-syn]');
      if (editSyn) {
        const pid = editSyn.getAttribute('data-edit-syn');
        const p = state.papers.find(function (x) { return x.id === pid; });
        if (!p) return;
        document.getElementById('syn-paper-id').value = p.id;
        document.getElementById('syn-paper-label').textContent = p.title;
        document.getElementById('syn-claims').value = (p.synthesis && p.synthesis.claims) || '';
        document.getElementById('syn-evidence').value = (p.synthesis && p.synthesis.evidence) || '';
        document.getElementById('syn-methods').value = (p.synthesis && p.synthesis.methods) || '';
        document.getElementById('syn-limitations').value = (p.synthesis && p.synthesis.limitations) || '';
        document.getElementById('modal-synthesis').classList.add('open');
        return;
      }

      if (e.target.id === 'btn-clear-filters') {
        state.filters = {
          query: '', topic: 'ALL', region: 'ALL', journal: 'ALL', period: 'ALL',
          author: 'ALL', yearFrom: '', yearTo: '', duplicateFilter: 'ALL', sortBy: 'year_desc'
        };
        renderMain();
        return;
      }

      if (e.target.id === 'btn-dl-qgis-geojson') {
        const out = buildExportOutput('qgis_geojson');
        triggerDownload(out.filename, out.text, out.mime);
        return;
      }

      if (e.target.id === 'btn-dl-qgis-csv') {
        const out = buildExportOutput('qgis_csv');
        triggerDownload(out.filename, out.text, out.mime);
        return;
      }

      if (e.target.id === 'btn-dl-matrix-md') {
        const m = ResearchEngine.generateLiteratureMatrix(state.papers, state.matrixTopic);
        triggerDownload('literature-review-matrix.md', m.markdown, 'text/markdown;charset=utf-8');
        return;
      }

      if (e.target.id === 'btn-dl-matrix-csv') {
        const m = ResearchEngine.generateLiteratureMatrix(state.papers, state.matrixTopic);
        triggerDownload('literature-review-matrix.csv', m.csv, 'text/csv;charset=utf-8');
      }
    });

    document.body.addEventListener('input', function (e) {
      if (e.target.id === 'f-query') {
        state.filters.query = e.target.value;
        renderMain();
        const inp = document.getElementById('f-query');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      } else if (e.target.id === 'f-year-from') { state.filters.yearFrom = e.target.value; renderMain(); }
      else if (e.target.id === 'f-year-to') { state.filters.yearTo = e.target.value; renderMain(); }
    });

    document.body.addEventListener('change', function (e) {
      const id = e.target.id;
      if (id === 'f-topic') { state.filters.topic = e.target.value; renderMain(); }
      else if (id === 'f-region') { state.filters.region = e.target.value; renderMain(); }
      else if (id === 'f-period') { state.filters.period = e.target.value; renderMain(); }
      else if (id === 'f-author') { state.filters.author = e.target.value; renderMain(); }
      else if (id === 'f-journal') { state.filters.journal = e.target.value; renderMain(); }
      else if (id === 'f-dup') { state.filters.duplicateFilter = e.target.value; renderMain(); }
      else if (id === 'f-sort') { state.filters.sortBy = e.target.value; renderMain(); }
      else if (id === 'site-f-region') { state.siteRegionFilter = e.target.value; renderMain(); }
      else if (id === 'site-f-period') { state.sitePeriodFilter = e.target.value; renderMain(); }
      else if (id === 'matrix-topic-select') { state.matrixTopic = e.target.value; renderMain(); }
    });

    document.body.addEventListener('submit', function (e) {
      if (e.target.id === 'form-add-citation') {
        e.preventDefault();
        const fd = new FormData(e.target);
        const src = String(fd.get('sourceId'));
        const dst = String(fd.get('targetId'));
        if (src === dst) { toast('동일한 논문 간에는 인용 관계를 추가할 수 없습니다.'); return; }
        state.citations.push({
          edgeId: 'cit_' + Date.now().toString(36),
          sourceId: src,
          targetId: dst,
          relationType: String(fd.get('relationType') || 'cites'),
          note: String(fd.get('note') || '').trim()
        });
        const ok = saveJsonStorage([[STORAGE_CITATIONS, state.citations]]);
        renderAll();
        if (ok) toast('상호 참조 관계를 추가했습니다.');
        else toast('인용 관계를 ' + SAVE_FAILED, true);
      } else if (e.target.id === 'form-add-site') {
        e.preventDefault();
        const fd = new FormData(e.target);
        const site = {
          siteId: 'SITE-U' + (state.sites.length + 1),
          siteName: String(fd.get('siteName') || '').trim(),
          region: String(fd.get('region') || '').trim(),
          subRegion: '',
          latitude: Number(fd.get('latitude')),
          longitude: Number(fd.get('longitude')),
          crs: 'EPSG:4326',
          period: String(fd.get('period') || '').trim(),
          dateRange: String(fd.get('dateRange') || '').trim(),
          siteType: String(fd.get('siteType') || '').trim(),
          linkedPaperIds: [],
          notes: String(fd.get('notes') || '').trim()
        };
        const check = ResearchEngine.validateSite(site);
        if (!check.valid) { toast(check.errors.join(' ')); return; }
        state.sites.push(site);
        const ok = saveJsonStorage([[STORAGE_SITES, state.sites]]);
        renderAll();
        if (ok) toast('유적 좌표 데이터를 추가했습니다.');
        else toast('유적을 ' + SAVE_FAILED, true);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    bindEvents();
    if (!restorePapers()) loadSample('all');
  });
})();
