# Phase 1 PoC — 목표주가 컨센서스 데이터 검증

네이버 금융(국내) 컨센서스 파싱과 Finnhub(해외) 목표주가 API 호출이
실제로 동작하는지 확인하기 위한 단독 테스트 스크립트입니다.

## 설치

```bash
npm install
```

## .env 파일 만들기 (Finnhub 키 저장용)

`poc` 폴더 안에 `.env` 라는 이름의 파일을 새로 만들고 아래처럼 키를 넣어주세요.
(파일명이 `.env`뿐이라 탐색기에서 만들기 번거로우면 터미널에서 만드는 게 편해요.)

```bash
# macOS/Linux 터미널
echo "FINNHUB_API_KEY=발급받은_실제_키" > .env

# Windows PowerShell
"FINNHUB_API_KEY=발급받은_실제_키" | Out-File -Encoding utf8 .env
```

또는 VS Code 등 에디터에서 `poc` 폴더 안에 새 파일을 만들고 파일명을
`.env`로 저장한 뒤(확장자 없음, 파일명 자체가 `.env`) 아래 내용을 넣어도 됩니다.

```
FINNHUB_API_KEY=발급받은_실제_키
```

- `finnhub-poc.js`는 실행 시 `.env` 파일이 있으면 자동으로 읽어옵니다(dotenv 사용).
- `.env` 파일은 API 키가 들어있으니 **깃허브에 올리지 않도록** `.gitignore`에 `.env`를
  추가해두는 걸 권장드립니다.
- `naver-consensus-poc.js`는 API 키가 필요 없어서 `.env` 설정 없이 바로 실행 가능합니다.

## 1) 네이버 금융 컨센서스 파싱 테스트 (국내 종목)

```bash
node naver-consensus-poc.js 005930   # 삼성전자
node naver-consensus-poc.js 035420   # 네이버
```

- `main.naver?code=` 페이지를 EUC-KR로 디코딩한 뒤, "목표주가" / "투자의견" 텍스트를
  기준으로 값을 찾습니다 (class명이 아닌 레이블 텍스트 기준 — 구조 변경에 좀 더 강건).
- 값이 정상 출력되지 않으면 콘솔에 뜨는 `[진단]` 메시지를 참고해 브라우저
  개발자도구(F12)로 실제 셀렉터를 확인 후 `findValueByLabel` 로직을 보강해주세요.
- 로직 자체는 `node -e "..."` 형태의 오프라인 fixture 테스트로 1차 검증되었습니다
  (고정 HTML 파싱 성공 확인). 다만 실제 finance.naver.com 응답으로는 아직
  검증되지 않았으니, 처음 실행 시 결과를 꼭 눈으로 확인해주세요.

## 2) Finnhub 목표주가/투자의견 조회 테스트 (미국 종목)

```bash
node finnhub-poc.js AAPL
```

- 위 `.env` 파일을 만들어뒀다면 별도 설정 없이 바로 실행됩니다.
- `.env` 없이 임시로 넘기고 싶다면:
  ```bash
  # macOS/Linux
  FINNHUB_API_KEY=발급받은키 node finnhub-poc.js AAPL

  # Windows PowerShell
  $env:FINNHUB_API_KEY="발급받은키"; node finnhub-poc.js AAPL
  ```
- API 키는 https://finnhub.io 에서 무료로 발급받을 수 있습니다.
- `price-target`, `recommendation`(투자의견 분포), `quote`(현재가) 3개 엔드포인트를
  병렬 호출해 하나의 결과로 합칩니다.
- 로직은 mock 응답으로 오프라인 검증 완료했습니다.

## 실행 환경 관련 안내

이 코드는 Claude 작업 환경(샌드박스)에서 **실제 네트워크 호출까지는 검증하지 못했습니다.**
샌드박스 네트워크는 npm/pypi 등 패키지 레지스트리만 허용되어 있어
`finance.naver.com`, `finnhub.io`에는 접근할 수 없기 때문입니다.
대신 각 스크립트의 핵심 로직(HTML 파싱, 응답 조합/계산)은 고정 데이터(fixture/mock)로
오프라인 단위 테스트를 거쳐 문법 오류나 로직 실수는 없는 상태입니다.

실제 라이브 데이터로는 로컬 PC(예: 자동매매 서버로 쓰시는 Windows PC)나
Vercel 개발 환경에서 직접 실행해 결과를 확인해주세요. 특히 네이버 쪽은
비공식 크롤링이라 실제 페이지 구조와 다를 가능성이 있어, 첫 실행 결과를
꼭 확인하시는 걸 권장드립니다.

## 다음 단계

두 스크립트 모두 정상 동작을 확인하면:
1. `naver-consensus-poc.js`의 `parseConsensusFromHtml` / `fetchNaverConsensus`를
   `/api/target-price` 서버리스 함수의 국내 분기 로직으로 이식
2. `finnhub-poc.js`의 `fetchFinnhubData`를 해외 분기 로직으로 이식
3. 종목 판별 모듈(국내/해외 자동 구분)과 연결
