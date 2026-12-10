# Personal Research Toolkit — 독립형 연구자료 관리 모듈

고고학·역사학 연구자가 **별도 서버, 유료 API, 인증정보, 외부 AI 호출 없이** 개인 PC/모바일 브라우저에서 서지자료, 논문 비평(주장·근거·연구 방법·한계), 인용 관계, 유적·좌표·편년 데이터를 통합 관리하고 **QGIS · Zotero** 및 버전드 연구 JSON과 양방향 호환하는 로컬 연구 도구입니다.

> **데이터 안내**: 저장소에 포함된 샘플은 모두 100% 합성 데이터입니다(가상의 저자·유적, 예약 DOI `10.9999/…`). 실제 논문·미공개 발굴·연구 데이터는 포함하지 않습니다. 사용자가 불러온 자료는 브라우저 `localStorage`에만 저장되며, 도구는 외부 네트워크 요청을 보내지 않습니다.

## 기존 공개 라이브러리 검토 및 중복 개발 최소화 전략

무서버·무CDN 로컬 환경(`file://` 즉시 실행)에서도 안정적으로 동작하면서 기존 표준과 공개 생태계를 최대한 존중하기 위해 아래와 같이 검토·설계했습니다.

| 영역 | 검토한 공개 라이브러리 / 표준 | 라이선스 | 본 모듈 채택 방식 |
| --- | --- | --- | --- |
| 서지 교환 표준 | [Zotero Bibliographic Data Formats](https://www.zotero.org/support/dev/data_formats) (CSL-JSON, RIS, BibTeX) | 오픈 표준 | 내부 모델을 CSL-JSON 1.0 호환 구조로 통일하고 RIS/BibTeX/CSL-JSON 입출력 구현 |
| 서지 변환 라이브러리 | [@citation-js/core](https://github.com/citation-js/citation-js) | MIT | npm 번들러 없이 `file://` 실행을 보장하기 위해 경량 파서 내장 (CSL-JSON 규격 100% 호환) |
| Excel (`.xlsx`) 파싱 | [SheetJS CE](https://github.com/SheetJS/SheetJS.github.io/blob/master/LICENSE) | Apache-2.0 | 브라우저 내장 `DecompressionStream`/Node `zlib` 기반 경량 OOXML 리더 내장 + `window.XLSX` 선택적 드롭인 어댑터 제공 (구형 `.xls`나 복잡한 수식 파일 필요 시 `vendor/xlsx.full.min.js`만 추가하면 자동 위임) |
| CSV 파싱 | [PapaParse](https://github.com/mholt/PapaParse) | MIT | RFC 4180 경량 파서 내장 + `window.Papa` 선택적 드롭인 어댑터 제공 |
| 공간정보 GIS | GeoJSON (RFC 7946) · QGIS Delimited Text (EPSG:4326) | 오픈 표준 | 외부 라이브러리 없이 WGS 84(`EPSG:4326`) 표준 CSV(UTF-8 BOM) 및 GeoJSON `FeatureCollection` 직접 생성 |

## 핵심 기능

1. **멀티 포맷 연구자료 가져오기 (Excel `.xlsx` · CSV · RIS · BibTeX · JSON)**
   - Excel(`.xlsx`), CSV(한/영 컬럼 자동 매핑), Zotero/RISS RIS(`.ris`), BibTeX(`.bib`), Zotero CSL-JSON 및 버전드 연구 JSON(`personal-ai-os.research.v1`, 식별자는 하위 호환을 위해 유지) 지원
2. **다중 조건 검색 및 분류**
   - 저자, 연도 범위, 제목, 학술지, 연구 주제, 지역, 편년(시대), 중복 여부별 실시간 검색·필터링 및 정렬
3. **비파괴적 서지정보 중복 탐지**
   - 정규화 DOI 완전 일치, 정규화 제목·연도 일치, 제1저자·연도·제목 토큰 유사도(75%+) 기반 중복 클러스터링 (원본 레코드 자동 삭제 금지)
4. **논문별 핵심 분석 기록**
   - 각 문헌에 **핵심 주장(Claims)·근거(Evidence)·연구 방법(Methods)·한계(Limitations)**를 구조화하여 로컬 저장
5. **연구자료 간 상호 참조 및 인용 관계 관리**
   - `인용(cites)`, `지지·보강(supports)`, `비판·반론(critiques)`, `방법론 확장(extends)`, `동일 유적 비교(same_site)` 방향성 그래프 관리 및 핵심 피인용 허브 문헌 집계
6. **유적명 · 지역 · 좌표 · 편년 데이터 관리 및 QGIS 내보내기**
   - `EPSG:4326` 좌표 유효성 검증, 유적 유형·연대 범위·연결 문헌 관리
   - **QGIS CSV** (UTF-8 BOM, 한글 깨짐 방지) 및 **QGIS GeoJSON** (RFC 7946 `[longitude, latitude]`) 원클릭 내보내기
7. **연구 주제별 문헌 검토 매트릭스 생성**
   - 주제별 비교 표 자동 생성 및 마크다운(`.md`)·CSV(`.csv`) 내보내기
8. **Zotero 호환 및 연구 JSON 내보내기**
   - `personal-ai-os.research.v1` JSON, Zotero CSL-JSON, RIS(`.ris`), BibTeX(`.bib`) 지원

## 디렉터리 구조

```text
personal-research-toolkit/
├── index.html                  # 무서버 로컬 실행 엔트리포인트
├── README.md                   # 프로젝트 개요 및 공개 라이브러리 검토
├── TEST_REPORT.md              # 자동화 테스트 결과 (14/14 PASS)
├── INTEGRATION_GUIDE.md        # 기존 연구자료·Zotero·QGIS·연구 JSON 통합 가이드
├── samples/                    # 100% 합성 고고학·역사학 샘플 5종
│   ├── research_sample.xlsx    # 실제 Excel 워크북
│   ├── research_sample.csv
│   ├── research_sample.ris
│   ├── research_sample.bib
│   └── research_sample.json    # Zotero CSL-JSON
├── src/
│   ├── css/
│   │   └── styles.css          # PC·모바일 반응형 스타일시트
│   └── js/
│       ├── xlsx-reader.js      # 무의존 OOXML .xlsx 리더 + SheetJS 어댑터
│       ├── bib-parsers.js      # Excel·CSV·RIS·BibTeX·JSON/CSL-JSON 파서
│       ├── bib-dedup.js        # 비파괴적 서지 중복 탐지
│       ├── research-engine.js  # 검색·인용 그래프·유적/GIS·매트릭스·내보내기
│       ├── sample-data.js      # 내장 합성 연구 데이터셋
│       └── app.js              # UI 컨트롤러 및 로컬 상태 관리
└── tests/
    └── run-tests.js            # 무의존 Node.js 자동화 테스트 (14개 케이스)
```

## 실행 및 테스트 방법

1. **로컬 웹 실행**: 압축 해제 후 `index.html`을 최신 브라우저로 직접 열면 서버 없이 즉시 동작합니다.
2. **자동화 테스트**: Node.js v18 이상에서 별도 패키지 설치 없이 실행합니다.

```bash
node tests/run-tests.js   # 또는 npm test
```

## 라이선스

MIT — `LICENSE` 참조. 외부 라이브러리를 번들하지 않으며, 선택적 드롭인(SheetJS CE·PapaParse)은 사용자가 직접 추가할 때만 쓰입니다.
