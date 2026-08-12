/**
 * Phase 1 PoC: Finnhub - 목표주가 컨센서스 + 투자의견 분포 조회 (미국 종목용)
 *
 * 실행 (.env 파일에 FINNHUB_API_KEY를 넣어뒀다면 그냥):
 *   node finnhub-poc.js AAPL
 *
 * .env 없이 바로 넘기고 싶다면:
 *   FINNHUB_API_KEY=발급받은키 node finnhub-poc.js AAPL   (macOS/Linux)
 *   $env:FINNHUB_API_KEY="발급받은키"; node finnhub-poc.js AAPL   (Windows PowerShell)
 *
 * API 키 발급: https://finnhub.io (무료 가입, 무료 플랜으로 충분)
 */

// .env 파일이 있으면 자동으로 불러오고, 없으면(dotenv 미설치 포함) 조용히 무시
try {
  require('dotenv').config();
} catch (_) {
  // dotenv가 없어도 환경변수를 직접 넘겨서 실행 가능하므로 에러로 처리하지 않음
}

async function fetchFinnhubData(symbol) {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) {
    throw new Error(
      '환경변수 FINNHUB_API_KEY가 설정되지 않았습니다. https://finnhub.io 에서 무료 발급받아 설정해주세요.'
    );
  }

  const base = 'https://finnhub.io/api/v1';

  const [priceTargetRes, recommendationRes, quoteRes] = await Promise.all([
    fetch(`${base}/stock/price-target?symbol=${symbol}&token=${apiKey}`),
    fetch(`${base}/stock/recommendation?symbol=${symbol}&token=${apiKey}`),
    fetch(`${base}/quote?symbol=${symbol}&token=${apiKey}`),
  ]);

  if (!priceTargetRes.ok) throw new Error(`price-target 요청 실패: HTTP ${priceTargetRes.status}`);
  if (!recommendationRes.ok) throw new Error(`recommendation 요청 실패: HTTP ${recommendationRes.status}`);
  if (!quoteRes.ok) throw new Error(`quote 요청 실패: HTTP ${quoteRes.status}`);

  const priceTarget = await priceTargetRes.json();
  const recommendationTrends = await recommendationRes.json(); // 최근 기간별 배열, [0]이 최신
  const quote = await quoteRes.json();

  const latest = Array.isArray(recommendationTrends) ? recommendationTrends[0] : null;
  const currentPrice = typeof quote.c === 'number' ? quote.c : null;

  const gapFromCurrent =
    currentPrice && priceTarget.targetMean
      ? (((priceTarget.targetMean - currentPrice) / currentPrice) * 100).toFixed(1) + '%'
      : null;

  return {
    symbol,
    currentPrice,
    targetPrice: {
      average: priceTarget.targetMean ?? null,
      high: priceTarget.targetHigh ?? null,
      low: priceTarget.targetLow ?? null,
      opinionCount: priceTarget.numberAnalysts ?? null,
      lastUpdated: priceTarget.lastUpdated ?? null,
      gapFromCurrent,
    },
    recommendation: latest
      ? {
          strongBuy: latest.strongBuy,
          buy: latest.buy,
          hold: latest.hold,
          sell: latest.sell,
          strongSell: latest.strongSell,
          period: latest.period,
        }
      : null,
    fetchedAt: new Date().toISOString(),
  };
}

module.exports = { fetchFinnhubData };

if (require.main === module) {
  const symbol = (process.argv[2] || 'AAPL').toUpperCase();

  fetchFinnhubData(symbol)
    .then((data) => console.log(JSON.stringify(data, null, 2)))
    .catch((err) => {
      console.error('에러 발생:', err.message);
      process.exit(1);
    });
}
