# 기존 연구자료 · Zotero · QGIS · 연구 JSON 통합 가이드

본 문서는 개인 PC에 흩어져 있는 기존 고고학·역사학 서지 파일(Excel, CSV, Zotero)을 **Personal Research Toolkit**으로 통합하고, 분석 결과를 **QGIS**, **Zotero**, 버전드 연구 JSON으로 안전하게 연계하는 절차를 안내합니다.

## 1. 기존 연구자료 가져오기 (Excel · CSV · Zotero)

### A. Excel(`.xlsx`) / CSV 표 형식 자료

첫 번째 행을 헤더로 인식하며, 한글·영문 컬럼명을 모두 자동 매핑합니다.

| 권장 컬럼명 (한글 / 영문) | 설명 |
| --- | --- |
| `제목` / `title` | 논문·보고서 제목 (필수) |
| `저자` / `authors` | 복수 저자는 `;` 또는 `and`로 구분 |
| `연도` / `year` | 4자리 출판 연도 |
| `학술지` / `journal` | 학술지명·단행본·발굴보고서 발행처 |
| `주제` / `topic` | 문헌 검토 매트릭스 그룹 기준 (예: `취락·공간분석`, `묘제·사회구조`) |
| `지역` / `region` | 연구 권역 (예: `충청권`, `영남권`, `남해안권`) |
| `편년` / `period` | 시대 구분 (예: `신석기`, `청동기`, `삼국시대`, `고려시대`, `조선시대`) |
| `유적명` / `sites` | 관련 유적명 (`;` 구분 가능) |
| `DOI` / `doi` | 서지 중복 탐지 1순위 키 |
| `핵심주장` / `claims`, `근거` / `evidence`, `연구방법` / `methods`, `한계` / `limitations` | 문헌 검토 매트릭스 자동 반영 항목 |

> **복잡한 구형 `.xls` 또는 수식 기반 Excel 파일**: 기본 내장 OOXML 리더는 표준 `.xlsx`를 서버 없이 바로 읽습니다. 만약 구형 `.xls` 지원이 필요하면 Apache-2.0 라이선스의 `SheetJS CE`(`xlsx.full.min.js`)를 로컬 `vendor/` 폴더에 배치하고 `index.html`에 `<script defer src="vendor/xlsx.full.min.js"></script>` 한 줄만 추가하면 `XlsxReader`가 자동으로 위임합니다.

### B. Zotero 라이브러리 가져오기 / 내보내기

1. **Zotero → 본 모듈**: Zotero에서 컬렉션 우클릭 → `컬렉션 내보내기(Export Collection)` → **CSL JSON**, **RIS**, 또는 **BibTeX** 선택 후 본 모듈의 **자료 가져오기** 모달에 드래그합니다.
2. **본 모듈 → Zotero**: **내보내기** 모달에서 `Zotero CSL-JSON`, `Zotero RIS (.ris)`, 또는 `BibTeX (.bib)`를 다운로드한 뒤 Zotero의 `파일 → 가져오기(Import)`로 바로 불러옵니다.

## 2. QGIS 공간분석 연동 (CSV · GeoJSON)

본 모듈의 **유적·좌표·QGIS** 탭에서 두 가지 표준 형식을 바로 내려받을 수 있습니다.

### A. GeoJSON 불러오기 (권장, 즉시 포인트 레이어 생성)

1. `QGIS GeoJSON 다운로드` 버튼으로 `qgis-archaeological-sites.geojson` 저장.
2. QGIS 상단 메뉴 `레이어(Layer) → 레이어 추가 → 벡터 레이어 추가`에서 해당 `.geojson` 파일을 선택하거나 QGIS 캔버스에 그대로 드래그 앤 드롭합니다.
3. 좌표계는 RFC 7946 표준(`EPSG:4326`, WGS 84, `[longitude, latitude]`)으로 자동 인식되며, `period`, `siteType`, `linkedPaperCount`, `linkedPaperTitles` 속성 필드로 심볼 분류·라벨링이 가능합니다.

### B. CSV 불러오기 (구분자로 분리된 텍스트 레이어)

1. `QGIS CSV 다운로드` 버튼으로 `qgis-archaeological-sites.csv` 저장 (UTF-8 BOM 포함으로 Excel과 QGIS 모두 한글 정상 표시).
2. QGIS `레이어 → 레이어 추가 → 구분자로 분리된 텍스트 레이어 추가` 선택:
   - 파일 인코딩: `UTF-8`
   - X 필드: `longitude` / Y 필드: `latitude`
   - 도형 좌표계(CRS): `EPSG:4326 - WGS 84`

## 3. 버전드 연구 JSON 활용 (`personal-ai-os.research.v1`)

본 모듈이 내보내는 `personal-ai-os-research-v1.json`은 버전드 스키마(스키마 식별자 고정·하위 호환)와 비공개 플래그를 갖는 단일 JSON입니다. 다른 도구·스크립트에서 아래처럼 읽을 수 있습니다. 스키마 식별자는 기존 사용자 파일과의 호환을 위해 그대로 유지합니다.

```javascript
// 연구 JSON 로컬 스냅샷 로더 예시 (Node.js)
const fs = require('fs');

function loadResearchSnapshot(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  if (data.schema !== 'personal-ai-os.research.v1') {
    throw new Error(`Unsupported schema: ${data.schema}`);
  }
  return {
    meta: data.meta,                   // privateResearchOnly: true, externalApiUsed: false
    stats: data.stats,                 // 고유 문헌 수, 중복 그룹 수, 인용 수, 유적 수
    uniquePapers: data.papers.filter((p) => !p.isDuplicate),
    citations: data.citations,         // 방향성 인용·상호참조 그래프
    sites: data.sites,                 // EPSG:4326 유적·편년 목록
    literatureMatrix: data.literatureMatrix // 주제별 문헌 검토 매트릭스
  };
}
```

## 4. 연구 데이터 보안 수칙

- 모든 작업 파일(`personal-ai-os-research-v1.json`, `.geojson`, `.csv`)은 개인 로컬 디스크 또는 암호화된 개인 백업 드라이브에만 보관하고, 공개 저장소에 커밋하지 마십시오(이 저장소 자체가 아니라 **사용자의 연구 데이터**에 대한 수칙입니다).
- 실제 미공개 발굴 좌표나 개인 연구 노트를 입력할 때도 본 모듈은 외부 네트워크 요청을 전혀 발생시키지 않으며, 브라우저 `localStorage` 초기화 버튼으로 로컬 캐시를 즉시 비울 수 있습니다.
