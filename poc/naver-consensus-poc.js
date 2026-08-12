/**
 * Phase 1 PoC: 네이버 금융 - 투자의견/목표주가 컨센서스 파싱
 *
 * 실행: node naver-consensus-poc.js 005930
 *
 * 주의:
 * - finance.naver.com은 비공식 소스이며 구버전 페이지는 EUC-KR 인코딩을 사용합니다.
 * - 페이지 구조가 수시로 바뀔 수 있어, class명 대신 "목표주가" "투자의견" 같은
 *   레이블 텍스트를 기준으로 값을 찾는 방식(텍스트 앵커링)을 사용해 구조 변경에
 *   좀 더 강건하게 만들었습니다.
 * - 이 스크립트는 finance.naver.com 접근이 가능한 로컬/서버 환경(Node 18+)에서
 *   실행해야 합니다.
 */

const cheerio = require('cheerio');
const iconv = require('iconv-lite');

// 테스트용: URL을 직접 fetch하지 않고 이미 받아온 HTML 문자열을 파싱만 하고 싶을 때 사용
function parseConsensusFromHtml(html, code) {
  const $ = cheerio.load(html);

  const stockName = $('.wrap_company h2 a').first().text().trim() || null;

  const currentPriceText = $('.no_today .blind').first().text().trim();
  const currentPrice = currentPriceText ? Number(currentPriceText.replace(/,/g, '')) : null;

  function findValueByLabel(labelText) {
    let value = null;
    $('th, dt, em, strong, span').each((_, el) => {
      const text = $(el).text().trim();
      if (text === labelText) {
        const next = $(el).next('td, dd, span, strong, em');
        if (next.length) {
          value = next.first().text().trim();
          return false; // cheerio.each: false를 리턴하면 루프 중단
        }
      }
    });
    return value;
  }

  const targetPriceRaw = findValueByLabel('목표주가');
  const opinionRaw = findValueByLabel('투자의견');

  const result = {
    code,
    stockName,
    currentPrice,
    targetPriceRaw: targetPriceRaw || null,
    opinionRaw: opinionRaw || null,
    fetchedAt: new Date().toISOString(),
  };

  if (!targetPriceRaw) {
    console.warn(
      '[진단] "목표주가" 레이블을 찾지 못했습니다. 브라우저 개발자도구(F12)로 실제 종목 페이지에서 ' +
        '"목표주가" 텍스트를 검사(Inspect)한 뒤, findValueByLabel 함수의 셀렉터를 실제 구조에 맞게 보강해주세요.'
    );
  }

  return result;
}

async function fetchNaverConsensus(code) {
  const url = `https://finance.naver.com/item/main.naver?code=${code}`;

  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
    },
  });

  if (!res.ok) {
    throw new Error(`네이버 금융 요청 실패: HTTP ${res.status}`);
  }

  const buffer = Buffer.from(await res.arrayBuffer());
  const html = iconv.decode(buffer, 'EUC-KR');

  return parseConsensusFromHtml(html, code);
}

module.exports = { parseConsensusFromHtml, fetchNaverConsensus };

// 스크립트로 직접 실행했을 때만 네트워크 호출 수행
if (require.main === module) {
  const code = process.argv[2] || '005930'; // 기본값: 삼성전자

  fetchNaverConsensus(code)
    .then((data) => console.log(JSON.stringify(data, null, 2)))
    .catch((err) => {
      console.error('에러 발생:', err.message);
      process.exit(1);
    });
}
