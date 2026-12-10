/**
 * Personal Research Toolkit — Local Archaeology & History Research Manager
 * Module: 100% Synthetic Archaeology & History Research Datasets
 * Notice: Purely synthetic/fictional authors, titles, DOIs (10.9999/synth.*),
 *         and illustrative synthetic site coordinates for offline private testing.
 *         Contains ZERO real personal papers, unpublished data, or exam materials.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.PRT = root.PRT || {};
    root.PRT.SampleData = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Synthetic CSV export (Korean & English headers mixed compatibility)
  const SAMPLE_CSV = [
    'id,title,authors,year,journal,volume,issue,pages,doi,topic,region,period,sites,keywords,claims,evidence,methods,limitations',
    'p_synth_01,"중부 내륙 청동기 취락의 수계 입지와 가시권 분석 (합성 연구)","김가상; 이모의",2024,"가상고고학보",42,2,"15-48","10.9999/synth.2024.001","취락·공간분석","충청권","청동기","가상리 청동기 취락 유적","청동기; 취락; QGIS; 가시권; 수계입지","대규모 취락은 하천 범람원을 피한 완경사 구릉에 집중하며 상호 가시권 네트워크를 형성한다.","합성 표본 24개 주거지 군집의 고도·경사도 및 누적 가시권 분석 결과","QGIS DEM 지형분석, 누적 가시권(Viewshed), 최소비용경로(LCP)","가상 표본 크기가 제한적이며 식생 차폐 변수가 반영되지 않음"',
    'p_synth_02,"남부 해안 패총 유적의 패각층 퇴적과 계절성 복원 (합성 연구)","박합성",2023,"모의선사연구",19,1,"61-92","10.9999/synth.2023.014","생업·환경고고학","남해안권","신석기","합성포 패총 유적","신석기; 패총; 안정동위원소; 생업경제","해안 패총의 어패류 채집은 봄~초가을에 집중되었으며 동절기에는 내륙 수렵 의존도가 증가했다.","합성 패각 산소동위원소(δ18O) 성장선 프로파일 및 동물유체 조성비","패각 성장선 분석, 안정동위원소 질량분석, 층위별 종다양성 지수","미세 토양 체질 표본 누락으로 소형 어류 비중이 과소평가될 수 있음"',
    'p_synth_03,"고대 산성의 축조 기법 변화와 교통로 통제 체계 (합성 연구)","최예시; 정가설",2025,"가상역사학연구",58,3,"103-140","10.9999/synth.2025.008","성곽·정치체","경기·강원권","삼국시대","모의산성 유적","산성; 축성기법; 교통로; 삼국시대; 영역통제","6세기 후반 이후 내탁식에서 협축식 석성으로 전환되면서 주요 하천 도하 지점 통제가 강화되었다.","성벽 단면 층위 비교, 성돌 가공 흔적 계측, 고지도 교통로 중첩","층위학적 편년, 석재 계측 통계, 역사지리 GIS 중첩","문헌 사료의 지명 비정에 복수 해석 가능성이 남아 있음"',
    'p_synth_04,"가마터 출토 자기편의 태토 성분과 유통망 추정 (합성 연구)","한샘플",2022,"모의도자사논총",11,2,"27-59","10.9999/synth.2022.004","생산·유통","호남권","고려시대","샘플골 가마터 유적","고려청자; 가마터; XRF; 유통망; 태토분석","특정 미량원소(Rb/Sr) 비율을 통해 내륙 소비지 출토 자기편의 생산 가마 권역을 구분할 수 있다.","합성 도편 60점의 비파괴 XRF 성분 주성분분석(PCA) 군집","휴대용 XRF 비파괴 분석, 주성분분석(PCA), 군집분석","유약 두께 편차에 따른 표면 측정 오차 보정이 추가로 필요함"'
  ].join('\n');

  // Synthetic RIS export (Zotero / RISS compatible — includes 1 intentional DOI duplicate of p_synth_01)
  const SAMPLE_RIS = [
    'TY  - JOUR',
    'TI  - 중부 내륙 청동기 취락의 수계 입지와 가시권 분석 (합성 연구)',
    'AU  - 김가상',
    'AU  - 이모의',
    'PY  - 2024',
    'T2  - 가상고고학보',
    'VL  - 42',
    'IS  - 2',
    'SP  - 15',
    'EP  - 48',
    'DO  - 10.9999/synth.2024.001',
    'KW  - 청동기',
    'KW  - 공간분석',
    'KW  - RIS중복검증',
    'N1  - Topic: 취락·공간분석 | Region: 충청권 | Period: 청동기 | Site: 가상리 청동기 취락 유적',
    'ER  - ',
    '',
    'TY  - JOUR',
    'TI  - 평야 지대 고분군 위계 구조와 부장품 조합의 계량 분석 (합성 연구)',
    'AU  - 오가상',
    'AU  - 박합성',
    'PY  - 2025',
    'T2  - 가상고고학보',
    'VL  - 43',
    'IS  - 1',
    'SP  - 77-118',
    'DO  - 10.9999/synth.2025.021',
    'KW  - 고분군',
    'KW  - 부장품',
    'KW  - 사회계층',
    'KW  - 대응분석',
    'N1  - Topic: 묘제·사회구조 | Region: 영남권 | Period: 삼국시대 | Site: 예시평야 고분군',
    'AB  - 합성 고분군 35기의 분구 직경과 부장품 조합을 대응분석으로 비교하여 상위 수장층의 위계 분화를 검토하였다.',
    'ER  - '
  ].join('\n');

  // Synthetic BibTeX export (Zotero / LaTeX compatible — includes 1 fuzzy title+author duplicate of p_synth_03)
  const SAMPLE_BIBTEX = `@article{synth_choi2025_dup,
  title = {고대 산성의 축조 기법 변화와 교통로 통제 체계: 합성 연구 보론},
  author = {최예시 and 정가설},
  year = {2025},
  journal = {가상역사학연구},
  volume = {58},
  number = {3},
  pages = {103--140},
  topic = {성곽·정치체},
  region = {경기·강원권},
  period = {삼국시대},
  site = {모의산성 유적},
  keywords = {산성, 교통로, BibTeX중복검증}
}

@article{synth_eupseong2023,
  title = {조선 후기 읍성 공간 재편과 장시 네트워크의 변동 (합성 연구)},
  author = {윤예시},
  year = {2023},
  journal = {모의조선사연구},
  volume = {31},
  number = {4},
  pages = {145--182},
  doi = {10.9999/synth.2023.033},
  topic = {도시·역사지리},
  region = {영남권},
  period = {조선시대},
  site = {가설동 읍성 유적},
  keywords = {읍성, 장시, 역사지리, 공간재편, 고지도},
  claims = {18세기 이후 읍성 외곽 성문 앞 장시가 행정 중심에서 상업 거점으로 기능을 분화시켰다.},
  evidence = {가상 읍지·고지도 12종과 성문 외곽 발굴 유구 분포의 시기별 대조},
  methods = {문헌 사료 비판, 역사지리 지도 중첩(H-GIS), 네트워크 중심성 분석},
  limitations = {소규모 임시 장시의 위치는 문헌 기록이 불완전하여 추정 오차가 존재함}
}`;

  // Synthetic Zotero CSL-JSON export
  const SAMPLE_CSL_JSON = JSON.stringify(
    [
      {
        id: 'csl_synth_07',
        type: 'article-journal',
        title: 'Bayesian Radiocarbon Modeling for Synthetic Bronze Age Settlements',
        author: [
          { family: 'Synthetic', given: 'Alex' },
          { family: 'Kim', given: 'Gasang' }
        ],
        issued: { 'date-parts': [[2026]] },
        'container-title': 'Journal of Synthetic Archaeology',
        volume: '14',
        issue: '1',
        page: '12-34',
        DOI: '10.9999/synth.2026.007',
        topic: '편년·연대측정',
        region: '충청권',
        period: '청동기',
        siteNames: ['가상리 청동기 취락 유적'],
        keywords: ['방사성탄소', '베이지안', 'IntCal20', '청동기', '편년'],
        claims: '베이지안 층위 모델링을 적용하면 청동기 전기-중기 전환 구간의 연대 폭을 약 40% 축소할 수 있다.',
        evidence: '합성 탄화곡물 시료 18건의 AMS 연대 및 중복 주거지 층위 선후관계',
        methods: 'AMS 방사성탄소연대 측정, OxCal 스타일 베이지안 위상 모델링',
        limitations: '목탄 시료의 고목 효과(old-wood effect) 보정 가정이 결과에 민감함'
      }
    ],
    null,
    2
  );

  // Synthetic Archaeological / Historical Sites (EPSG:4326 illustrative coordinates, synthetic names)
  const SAMPLE_SITES = [
    {
      siteId: 'SITE-S01',
      siteName: '가상리 청동기 취락 유적',
      region: '충청권',
      subRegion: '모의군 가상면 (합성)',
      latitude: 36.6421,
      longitude: 127.4892,
      crs: 'EPSG:4326',
      period: '청동기',
      dateRange: 'BCE 1100 ~ BCE 500',
      siteType: '취락',
      linkedPaperIds: ['p_synth_01', 'csl_synth_07'],
      notes: '구릉 완경사면에 분포하는 합성 주거지 군집 표본 (테스트용 가상 좌표)'
    },
    {
      siteId: 'SITE-S02',
      siteName: '합성포 패총 유적',
      region: '남해안권',
      subRegion: '예시시 합성읍 (합성)',
      latitude: 34.8615,
      longitude: 128.4237,
      crs: 'EPSG:4326',
      period: '신석기',
      dateRange: 'BCE 4200 ~ BCE 2800',
      siteType: '패총',
      linkedPaperIds: ['p_synth_02'],
      notes: '해안 단구면에 형성된 합성 패각층 표본 (테스트용 가상 좌표)'
    },
    {
      siteId: 'SITE-S03',
      siteName: '모의산성 유적',
      region: '경기·강원권',
      subRegion: '가설시 모의면 (합성)',
      latitude: 37.5124,
      longitude: 127.6381,
      crs: 'EPSG:4326',
      period: '삼국시대',
      dateRange: 'CE 550 ~ CE 670',
      siteType: '산성',
      linkedPaperIds: ['p_synth_03'],
      notes: '하천 도하 지점을 조망하는 테뫼식·포곡식 복합 합성 산성 표본'
    },
    {
      siteId: 'SITE-S04',
      siteName: '샘플골 가마터 유적',
      region: '호남권',
      subRegion: '모의군 샘플면 (합성)',
      latitude: 34.6218,
      longitude: 126.7845,
      crs: 'EPSG:4326',
      period: '고려시대',
      dateRange: 'CE 1080 ~ CE 1230',
      siteType: '요지',
      linkedPaperIds: ['p_synth_04'],
      notes: '구릉 사면 등요 구조의 합성 도자기 생산 유적 표본'
    },
    {
      siteId: 'SITE-S05',
      siteName: '예시평야 고분군',
      region: '영남권',
      subRegion: '가상시 예시동 (합성)',
      latitude: 35.8412,
      longitude: 128.7514,
      crs: 'EPSG:4326',
      period: '삼국시대',
      dateRange: 'CE 400 ~ CE 560',
      siteType: '고분군',
      linkedPaperIds: [],
      notes: '충적 평야 인접 구릉에 조성된 합성 대형 봉토분 군집 표본'
    },
    {
      siteId: 'SITE-S06',
      siteName: '가설동 읍성 유적',
      region: '영남권',
      subRegion: '모의군 가설읍 (합성)',
      latitude: 35.2311,
      longitude: 128.8823,
      crs: 'EPSG:4326',
      period: '조선시대',
      dateRange: 'CE 1450 ~ CE 1890',
      siteType: '읍성',
      linkedPaperIds: ['bib_synth_eupseong2023'],
      notes: '조선 후기 성문 외곽 장시와 연계된 합성 읍성 표본'
    }
  ];

  // Synthetic citation / cross-reference edges
  const SAMPLE_CITATIONS = [
    {
      edgeId: 'cit_1',
      sourceId: 'csl_synth_07',
      targetId: 'p_synth_01',
      relationType: 'extends',
      note: '가상리 취락의 공간분석 결과에 베이지안 절대연대 편년 프레임을 결합'
    },
    {
      edgeId: 'cit_2',
      sourceId: 'p_synth_03',
      targetId: 'p_synth_01',
      relationType: 'cites',
      note: '하천 교통로 최소비용경로(LCP) GIS 산출 파라미터 인용'
    },
    {
      edgeId: 'cit_3',
      sourceId: 'bib_synth_eupseong2023',
      targetId: 'p_synth_03',
      relationType: 'critiques',
      note: '고대 산성 통제 모델과 조선 후기 읍성 상업 네트워크의 공간 논리 차이를 대비'
    },
    {
      edgeId: 'cit_4',
      sourceId: 'p_synth_04',
      targetId: 'p_synth_02',
      relationType: 'supports',
      note: '해안-내륙 교역 경로 복원 시 수운 접근성 변수 중요성을 지지'
    }
  ];

  return {
    SAMPLE_CSV: SAMPLE_CSV,
    SAMPLE_RIS: SAMPLE_RIS,
    SAMPLE_BIBTEX: SAMPLE_BIBTEX,
    SAMPLE_CSL_JSON: SAMPLE_CSL_JSON,
    SAMPLE_SITES: SAMPLE_SITES,
    SAMPLE_CITATIONS: SAMPLE_CITATIONS,
    DEFAULT_REFERENCE_DATE: '2026-12-09T13:30:00.000Z'
  };
});
