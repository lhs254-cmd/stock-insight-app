# 종목별 인사이트 웹앱

종목명/코드를 입력하면 관련 뉴스 5건, 증권사 목표주가 컨센서스, 핵심 재무 지표,
뉴스 감성 분석을 함께 보여주는 개인용 종목 인사이트 웹앱입니다. (React + Vite + Vercel Serverless)

## 현재 진행 상황

| 단계 | 상태 |
|---|---|
| 스코핑 / 스펙 | ✅ 완료 — `docs/stock-news-tech-spec.md` |
| Phase 1 PoC (컨센서스+Finnhub 로직 검증) | ✅ 완료 — `poc/` |
| 프로토타입 UI | ✅ 완료 — `src/components/StockInsightApp.jsx` |
| `/api` 서버리스 함수 연결 | ✅ 완료 — `api/news.js`, `api/target-price.js` (오프라인 mock 테스트 통과) |
| 매출/영업이익 YoY·QoQ 실데이터 연동 | ✅ 완료 — 국내 네이버 증권 모바일 JSON API, 해외 Finnhub financials-reported |
| 국내 종목명→코드 검색 (한글) | ✅ 완료 — 네이버 증권 자동완성 API |
| 실제 API 키로 라이브 테스트 | ⬜ **다음 할 일** — `.env`에 키 입력 필요 |
| 배포 | ⬜ 아직 |

> **왜 처음엔 "미검증"이 많았나요?** 이 프로젝트는 Claude 작업 환경(샌드박스)에서 만들어졌는데,
> 이 환경의 네트워크는 npm 패키지 레지스트리만 허용되어 있어 실제 라이브 API에는 접속해볼 수
> 없었습니다. 사용자와 함께 실제 브라우저 개발자도구로 진짜 응답 구조를 하나씩 확인하며
> 셀렉터/엔드포인트를 맞춰갔고, 그 과정에서 국내 데이터 소스를 네이버금융 HTML 크롤링 +
> 컴퍼니가이드(WiseReport) 스크래핑에서 **네이버 증권 모바일 공식(?) JSON API**
> (`m.stock.naver.com`, `polling.finance.naver.com`)로 전면 교체했습니다 — 훨씬 안정적이고
> 코드도 간결해졌습니다. 다만 여전히 비공식(문서화 안 된) API라 필드명이 바뀔 수 있으니,
> 문제가 생기면 콘솔의 `[진단]` 로그를 참고해주세요.

## 폴더 구조

```
stock-insight-app/
├── src/
│   ├── components/StockInsightApp.jsx   ← 메인 UI (목업 + /api 자동 폴백)
│   ├── App.jsx
│   ├── main.jsx
│   └── index.css
├── api/
│   ├── news.js            ← GET /api/news?query=...     (Vercel 서버리스 함수)
│   └── target-price.js    ← GET /api/target-price?query=...
├── poc/                    ← Phase 1 PoC 스크립트 (참고용, api/*.js로 이식됨)
├── docs/
│   └── stock-news-tech-spec.md   ← 전체 기술명세서
├── .env.example
└── package.json
```

## 시작하기 (Cursor / 로컬)

```bash
npm install
cp .env.example .env   # 그 다음 .env를 열어 실제 키 입력
npm run dev             # 프론트엔드만 (mock 데이터로 동작, http://localhost:5173)
```

`npm run dev`만으로는 `/api` 함수가 실행되지 않아 **항상 mock 데이터로 표시**됩니다
(화면 상단 배지가 "PROTOTYPE · MOCK DATA"로 뜨는 게 정상). `/api`까지 함께 로컬에서
테스트하려면 Vercel CLI가 필요합니다.

```bash
npm install -g vercel
vercel dev              # 프론트엔드 + /api를 한 번에 로컬 실행
```

`vercel dev` 실행 중 화면 상단 배지가 "LIVE · /api 연동됨"으로 바뀌면 실제 API 연결이
성공한 것입니다. 실패 시 자동으로 mock으로 폴백되니, 브라우저 콘솔과 터미널 로그를 함께
확인해주세요 (`api/news.js`, `api/target-price.js`에 `[진단]` 로그를 넣어뒀습니다).

## 다음 작업 제안 (우선순위 순)

1. **`.env` 파일 만들고 키 입력** (가장 먼저 할 일)
   ```bash
   cp .env.example .env
   ```
   `.env`를 열어 `NEWSAPI_KEY`, `FINNHUB_API_KEY`를 채워넣습니다. `ANTHROPIC_API_KEY` 또는
   `OPENAI_API_KEY`(감성분석·해외종목 뉴스 한국어 번역용) 중 하나는 선택 입력.
2. `vercel dev`로 국내(005930)/해외(AAPL) 둘 다 테스트
   - `npm install -g vercel` (처음 한 번만) → `vercel dev`
   - 브라우저에서 검색해보고, 상단 배지가 "LIVE · /api 연동됨"으로 바뀌는지 확인
   - 안 되면 터미널에 뜨는 `[진단]` 로그와 브라우저 콘솔을 같이 확인 (에러 메시지를 Claude에게 붙여넣으면 바로 디버깅 가능)
3. `ANTHROPIC_API_KEY` 또는 `OPENAI_API_KEY` 넣고 감성 분석(`sentiment`)과 해외종목 뉴스
   한국어 번역(`titleKo`) 응답이 정상 오는지 확인
4. Vercel에 배포하고 환경변수(`NEWSAPI_KEY`, `FINNHUB_API_KEY`, `ANTHROPIC_API_KEY` 또는 `OPENAI_API_KEY`) 등록
5. 요청 빈도 제한(rate limiting), 자동완성 UI 등 나머지 MVP 항목 마무리

## 참고 문서

- 전체 기술명세서: `docs/stock-news-tech-spec.md`
- PoC 스크립트 사용법: `poc/README.md`
