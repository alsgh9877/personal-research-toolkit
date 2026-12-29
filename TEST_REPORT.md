# 테스트 결과 보고서 — Personal Research Toolkit

## 1. 테스트 실행 개요

- **버전**: 1.0.1
- **실행 일시**: 2026-12-29 (KST)
- **실행 런타임**: Node.js `v24.22.1` (외부 npm 패키지 0개, 내장 `assert`·`fs`·`path`·`zlib`만 사용)
- **실행 명령**: `node tests/run-tests.js`
- **테스트 데이터**: 100% 합성 고고학·역사학 데이터 5종 (`research_sample.xlsx`, `research_sample.csv`, `research_sample.ris`, `research_sample.bib`, `research_sample.json` — 통합 9건, 유적 6곳, 인용 관계 4건)
- **최종 결과**: **19 / 19 통과 (PASS 100%, FAIL 0)**
- **이전 기록**: 1.0.0은 2026-12-09 Node.js `v18.20.4`에서 14 / 14 통과. 아래 표의 T01~T14 소요 시간은 그때 값

## 2. 테스트 케이스별 실행 결과

| ID | 테스트 항목 | 검증 내용 | 결과 | 소요 시간 |
| --- | --- | --- | --- | --- |
| T01 | Excel (`.xlsx`) 바이너리 워크북 파싱 | `openpyxl`로 생성한 실제 `samples/research_sample.xlsx`를 무의존 OOXML 리더로 파싱 (4건, 지역·핵심 주장 보존) | **PASS** | 9ms |
| T02 | CSV 서지·분석 기록 파싱 | RFC 4180 따옴표/쉼표 및 한/영 헤더 매핑, `δ18O` 근거 텍스트 보존 (4건) | **PASS** | 1ms |
| T03 | RIS 파싱 | Zotero/RISS 표준 태그(`TY`, `TI`, `AU`, `PY`, `T2`, `DO`, `KW`, `N1`, `ER`) 파싱 (2건) | **PASS** | 1ms |
| T04 | BibTeX (`.bib`) 파싱 | `@article`, 중첩 중괄호, `and` 저자 분리 및 편년·유적 메타데이터 추출 (2건) | **PASS** | 2ms |
| T05 | Zotero CSL-JSON 파싱 | `author: [{family, given}]`, `issued.date-parts`, `container-title`, `DOI` 파싱 (1건) | **PASS** | 0ms |
| T06 | 비파괴적 서지 중복 탐지 | 통합 9건 원본 보존, 고유 7건 및 중복 2그룹(DOI 일치 1건 + 유사 제목·제1저자·연도 일치 1건) 식별 | **PASS** | 0ms |
| T07 | 다중 검색 및 필터링 | 지역(`충청권` 2건), 연도 범위(`2024~2026` 4건), 키워드(`XRF` 1건) 정확 매칭 | **PASS** | 7ms |
| T08 | 논문별 핵심 분석 기록 | `claims`, `evidence`, `methods`, `limitations` 4개 필드 구조화 보존 확인 | **PASS** | 0ms |
| T09 | 인용·상호참조 그래프 분석 | 4개 방향성 관계 집계, 최다 피인용 허브 문헌(`p_synth_01`, 피인용 2건) 식별 | **PASS** | 0ms |
| T10 | 유적 좌표·편년 유효성 검증 | 합성 유적 6곳 `EPSG:4326` 통과, 범위 초과 위도(`120.5`) 정상 거부 | **PASS** | 0ms |
| T11 | QGIS CSV · GeoJSON 내보내기 | UTF-8 BOM CSV 헤더·좌표 확인, RFC 7946 GeoJSON `FeatureCollection` 6개 피처 및 `[longitude, latitude]` 순서 검증 | **PASS** | 1ms |
| T12 | 연구 주제별 문헌 검토 매트릭스 | 고유 7편 · 7개 주제 그룹화, 마크다운 표 및 CSV 출력 검증 | **PASS** | 1ms |
| T13 | Zotero & Personal AI OS JSON 왕복 검증 | CSL-JSON·RIS·BibTeX 7편 무손실 왕복 + `personal-ai-os.research.v1` JSON(문헌 9건·유적 6곳·인용 4건) 왕복 검증 | **PASS** | 3ms |
| T14 | 보안·비공개 원칙 정적 감사 | 전체 소스 대상 `fetch(`, `XMLHttpRequest`, 외부 AI API, `Authorization`, 외부 CDN 패턴 0건 확인 | **PASS** | 2ms |
| T06B | 다른 문헌 분리 | 보고서 권차·개설서 상하 등 다른 문헌은 합치지 않고, 애매한 쌍은 확인 필요로 표시 | **PASS** | 1ms |
| T_DOMAIN | 고고학 자료 처리 | 실제 유적의 합성 표시 제외, 쪽수 줄표, 뒤바뀐 연대 범위(뒤에 붙은 BC·천 단위 쉼표 포함) | **PASS** | 2ms |
| T_RESTORE | 가져온 논문 복원 | 가져오기 → 새로고침·다시 열기 뒤 복원 | **PASS** | 28ms |
| T_SAVE_FAIL | 저장 실패 알림 | 논문·유적·인용·분석 기록 저장 실패 시 실패 알림 | **PASS** | 26ms |
| T_BACKUP | JSON 백업 왕복 | 화면에서 내보내기 → 가져오기 → 다시 열기 | **PASS** | 8ms |

## 3. 합성 데이터 통합 검증 요약

- **통합 서지 레코드**: 9건 (CSV 4 + RIS 2 + BibTeX 2 + CSL-JSON 1) → 중복 탐지 후 **고유 문헌 7편**, 중복 2그룹(원본 삭제 0건)
- **상호 참조·인용 관계**: 4건 (`extends` 1, `cites` 1, `critiques` 1, `supports` 1)
- **유적·좌표(EPSG:4326) 데이터**: 6개 합성 유적 (신석기 1, 청동기 1, 삼국시대 2, 고려시대 1, 조선시대 1)
