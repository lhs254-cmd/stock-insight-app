/**
 * GET /api/target-price?query={검색어}
 *
 * 국내: 네이버 증권 모바일 JSON API (m.stock.naver.com / polling.finance.naver.com)
 *       - 쿠키/세션/토큰 불필요, HTML 파싱도 필요 없는 공개 JSON 엔드포인트
 * 해외: Finnhub price-target / quote / metric / financials-reported 조합
 *
 * 필요한 환경변수 (Vercel 대시보드에 등록):
 *  - FINNHUB_API_KEY
 *
 * 국내 데이터 소스 참고 (문서화되지 않은 API라 필드명이 바뀔 수 있음):
 *  - 종목명→코드: m.stock.naver.com/front-api/search/autoComplete
 *  - 실시간 현재가: polling.finance.naver.com/api/realtime/domestic/stock/{code}
 *  - PER/PBR/배당/시총/컨센서스: m.stock.naver.com/api/stock/{code}/integration
 *  - 분기 매출/영업이익: m.stock.naver.com/api/stock/{code}/finance/quarter
 *  - "목표주가 컨센서스" 필드명(consensusInfo 안)은 실제 응답으로 확인 못 해 여러 후보를 시도함.
 *    안 맞으면 [진단] 로그에 실제 필드 목록이 찍히니 그걸 보고 findRow 후보를 조정하면 됨.
 *
 * 매출/영업이익 YoY·QoQ:
 *  - finance/quarter는 순수 분기 데이터라(연간 섞임 없음) 4분기 전 값으로 YoY 계산 가능.
 *  - isConsensus:"Y"인 컬럼(추정치)은 계산에서 제외하고 확정 실적만 사용.
 *
 * 해외(Finnhub) 관련:
 *  - financials-reported의 XBRL concept명이 기업마다 조금씩 달라(Revenues vs
 *    RevenueFromContractWithCustomerExcludingAssessedTax 등) 여러 후보 concept을 순서대로 시도.
 *  - price-target은 무료 플랜에서 제외된 경우 403이 나며, 이땐 null로 처리(전체 실패 아님).
 */

/** 외부 사이트가 느리거나 응답이 없을 때 무한정 기다리지 않도록 제한시간을 건다. */
async function fetchWithTimeout(url, options = {}, timeoutMs = 6000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error(`요청 시간 초과 (${timeoutMs}ms): ${url}`);
    }
    throw err;
  } finally {
    clearTimeout(id);
  }
}

// m.stock.naver.com은 모바일 웹 클라이언트용 API라, 실제 모바일 브라우저처럼 보이는
// User-Agent를 실어보낸다 (없어도 되는 것으로 문서화되어 있었지만 방어적으로 추가).
const MOBILE_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';

function toNumber(str) {
  if (str === null || str === undefined) return null;
  const cleaned = String(str).replace(/,/g, '').trim();
  if (cleaned === '' || cleaned === '-') return null;
  const negative = cleaned.startsWith('(') && cleaned.endsWith(')');
  const num = Number(cleaned.replace(/[()]/g, ''));
  if (Number.isNaN(num)) return null;
  return negative ? -num : num;
}

/** "28.61배", "0.47%", "354,000" 처럼 단위가 붙은 문자열에서 숫자만 뽑아낸다 */
function parseKoreanNumber(str) {
  if (str === null || str === undefined) return null;
  const cleaned = String(str).replace(/,/g, '');
  const match = cleaned.match(/-?\d+(\.\d+)?/);
  return match ? Number(match[0]) : null;
}

/**
 * 미국 기업의 한글 이름 사전. 완벽하지 않지만(모든 종목을 커버하진 못함) 실사용에서
 * 자주 찾을 만한 대형주 위주로 등록해뒀다. 필요하면 여기에 계속 추가하면 된다.
 */
const KOREAN_NAME_TO_US_TICKER = {
  애플: 'AAPL',
  테슬라: 'TSLA',
  구글: 'GOOGL',
  알파벳: 'GOOGL',
  마이크로소프트: 'MSFT',
  아마존: 'AMZN',
  메타: 'META',
  페이스북: 'META',
  엔비디아: 'NVDA',
  넷플릭스: 'NFLX',
  나이키: 'NKE',
  스타벅스: 'SBUX',
  디즈니: 'DIS',
  월마트: 'WMT',
  코카콜라: 'KO',
  펩시: 'PEP',
  맥도날드: 'MCD',
  인텔: 'INTC',
  퀄컴: 'QCOM',
  어도비: 'ADBE',
  세일즈포스: 'CRM',
  오라클: 'ORCL',
  보잉: 'BA',
  골드만삭스: 'GS',
  비자: 'V',
  마스터카드: 'MA',
  페이팔: 'PYPL',
  우버: 'UBER',
  에어비앤비: 'ABNB',
  팔란티어: 'PLTR',
  리비안: 'RIVN',
  아이비엠: 'IBM',
  시스코: 'CSCO',
  스포티파이: 'SPOT',
  존슨앤존슨: 'JNJ',
  화이자: 'PFE',
  모더나: 'MRNA',
  아마드: 'AMD',
  에이엠디: 'AMD',
};

async function resolveMarketAndCode(query) {
  const q = query.trim();
  if (/^\d{6}$/.test(q)) return { market: 'KR', code: q };

  if (/[가-힣]/.test(q)) {
    // 한글이어도 유명 미국 기업 이름이면 먼저 매핑 사전에서 찾는다 (예: "애플" → AAPL)
    const mappedTicker = KOREAN_NAME_TO_US_TICKER[q];
    if (mappedTicker) return { market: 'US', code: mappedTicker };

    // 네이버 증권 모바일 자동완성 API. 인증/쿠키 불필요.
    try {
      const res = await fetchWithTimeout(
        `https://m.stock.naver.com/front-api/search/autoComplete?query=${encodeURIComponent(q)}&target=stock`,
        { headers: { 'User-Agent': MOBILE_USER_AGENT } }
      );
      if (res.ok) {
        const data = await res.json();
        const item = data?.result?.items?.[0];
        if (item?.code) {
          // 네이버 자동완성이 해외 종목도 함께 찾아줄 때가 있는데(예: "마이크론테크놀로지" → MU),
          // 국내 코드는 항상 6자리 숫자이므로 그게 아니면 해외 티커로 판단한다.
          if (/^\d{6}$/.test(item.code)) return { market: 'KR', code: item.code };
          return { market: 'US', code: item.code.toUpperCase() };
        }
        console.warn(`[진단] "${q}" 자동완성 결과가 비어있습니다. 응답 앞부분: ${JSON.stringify(data).slice(0, 200)}`);
      } else {
        console.warn(`[진단] "${q}" 자동완성 요청 실패: HTTP ${res.status}`);
      }
    } catch (e) {
      console.warn('[진단] 네이버 자동완성 실패:', e.message);
    }
    return { market: 'KR', code: null };
  }

  // 영문/숫자 입력: 짧고 공백 없는 형태(AAPL, BRK.B 등)면 이미 티커로 보고 바로 사용.
  // "Micron Technology"처럼 회사명으로 보이면 Finnhub 심볼 검색으로 실제 티커를 찾는다.
  const looksLikeTicker = /^[A-Za-z.\-]{1,6}$/.test(q);
  if (!looksLikeTicker) {
    const apiKey = process.env.FINNHUB_API_KEY;
    if (apiKey) {
      try {
        const searchRes = await fetchWithTimeout(
          `https://finnhub.io/api/v1/search?q=${encodeURIComponent(q)}&token=${apiKey}`
        );
        if (searchRes.ok) {
          const searchData = await searchRes.json();
          const results = searchData?.result || [];
          // 보통주 위주로, 우선주/워런트 등 파생 심볼(코드에 . 포함)은 최대한 피한다
          const best =
            results.find((r) => r.type === 'Common Stock' && !r.symbol.includes('.')) || results[0];
          if (best?.symbol) return { market: 'US', code: best.symbol.toUpperCase() };
          console.warn(`[진단] "${q}" Finnhub 심볼 검색 결과가 없습니다.`);
        } else {
          console.warn(`[진단] Finnhub 심볼 검색 요청 실패: HTTP ${searchRes.status}`);
        }
      } catch (e) {
        console.warn('[진단] Finnhub 심볼 검색 실패:', e.message);
      }
    }
  }

  return { market: 'US', code: q.toUpperCase() };
}

/**
 * 분기별 셀 배열({text, isEstimate}, 마지막이 최신)로 전년비(YoY, 4분기 전)·
 * 전분기비(QoQ)를 계산. isEstimate(추정치) 컬럼은 제외하고 확정 실적만 사용한다.
 */
function summarizeQuarterlyGrowth(periods, rawCells) {
  if (!rawCells || rawCells.length === 0) return null;

  const confirmed = rawCells
    .map((cell, idx) => ({ ...cell, idx }))
    .filter((cell) => !cell.isEstimate && cell.text !== '');

  if (confirmed.length === 0) return null;

  const last = confirmed[confirmed.length - 1];
  const prev = confirmed.length >= 2 ? confirmed[confirmed.length - 2] : null;
  const yoyBase = confirmed.length >= 5 ? confirmed[confirmed.length - 5] : null;

  const latest = toNumber(last.text);
  if (latest === null) return null;

  const qoqBaseNum = prev ? toNumber(prev.text) : null;
  const qoq = qoqBaseNum ? Number((((latest - qoqBaseNum) / Math.abs(qoqBaseNum)) * 100).toFixed(1)) : null;

  const yoyBaseNum = yoyBase ? toNumber(yoyBase.text) : null;
  const yoy = yoyBaseNum ? Number((((latest - yoyBaseNum) / Math.abs(yoyBaseNum)) * 100).toFixed(1)) : null;

  // 억원 단위 - 1만억 이상이면 조원으로 환산
  const value =
    Math.abs(latest) >= 10000 ? `${(latest / 10000).toFixed(1)}조원` : `${latest.toLocaleString('ko-KR')}억원`;

  return { value, yoy, qoq, period: periods[last.idx] || null };
}

async function fetchNaverTargetPrice(code) {
  // 1) 실시간 현재가
  let currentPrice = null;
  let changePct = null;
  try {
    const quoteRes = await fetchWithTimeout(
      `https://polling.finance.naver.com/api/realtime/domestic/stock/${code}`,
      { headers: { 'User-Agent': MOBILE_USER_AGENT } }
    );
    if (quoteRes.ok) {
      const quoteData = await quoteRes.json();
      const d = quoteData?.datas?.[0];
      currentPrice = parseKoreanNumber(d?.closePrice);
      changePct = parseKoreanNumber(d?.fluctuationsRatio);
      // 등락 비율에 부호가 안 붙어있는 API 형태를 대비해, 전일대비 가격차의 부호로 보정
      const compareNum = parseKoreanNumber(d?.compareToPreviousClosePrice);
      if (changePct !== null && changePct > 0 && compareNum !== null && compareNum < 0) {
        changePct = -changePct;
      }
      if (changePct === null) {
        console.warn(`[진단] 등락률(changePct)을 못 찾았습니다. datas[0] 실제 필드: ${JSON.stringify(d)}`);
      }
    } else {
      console.warn(`[진단] 실시간 시세 요청 실패: HTTP ${quoteRes.status}`);
    }
  } catch (e) {
    console.warn('[진단] 실시간 시세 조회 실패:', e.message);
  }

  // 2) 통합 스냅샷 (PER/PBR/배당수익률/시가총액/목표주가 컨센서스)
  let per = null;
  let pbr = null;
  let dividendYield = null;
  let marketCap = null;
  let targetPrice = null;
  try {
    const integRes = await fetchWithTimeout(`https://m.stock.naver.com/api/stock/${code}/integration`, {
      headers: { 'User-Agent': MOBILE_USER_AGENT },
    });
    if (integRes.ok) {
      const data = await integRes.json();
      const rows = data?.totalInfos || [];
      const findRow = (id) => rows.find((r) => r.code === id)?.value ?? null;

      per = parseKoreanNumber(findRow('per'));
      pbr = parseKoreanNumber(findRow('pbr'));
      dividendYield = parseKoreanNumber(findRow('dividendYieldRatio'));
      marketCap = findRow('marketValue'); // "2,069조 5,826억" 형태라 문자열 그대로 사용

      // 목표주가 컨센서스: 실제 로그에서 recommMean(투자의견 점수), priceTargetMea...(잘림)
      // 필드가 확인되어 priceTargetMean을 최우선 후보로 사용. 나머지는 예상 후보.
      const consensus = data?.consensusInfo;
      if (consensus) {
        const avgRaw =
          consensus.priceTargetMean ??
          consensus.targetPrice ??
          consensus.priceTarget ??
          consensus.avgTargetPrice ??
          consensus.consensusPrice;
        const avgNum = parseKoreanNumber(avgRaw);
        if (avgNum) {
          targetPrice = {
            average: avgNum,
            high: parseKoreanNumber(consensus.priceTargetHigh ?? consensus.highPrice ?? consensus.maxPrice),
            low: parseKoreanNumber(consensus.priceTargetLow ?? consensus.lowPrice ?? consensus.minPrice),
            opinionCount: parseKoreanNumber(
              consensus.priceTargetCount ?? consensus.researcherCount ?? consensus.analystCount
            ),
            buyRatio: null,
          };
        } else {
          console.warn(
            `[진단] consensusInfo에서 목표주가 필드를 못 찾았습니다. 실제 필드 목록: ${Object.keys(consensus).join(', ')}, ` +
              `전체 내용: ${JSON.stringify(consensus)}`
          );
        }
      }
    } else {
      console.warn(`[진단] 통합 스냅샷 요청 실패: HTTP ${integRes.status}`);
    }
  } catch (e) {
    console.warn('[진단] 통합 스냅샷 조회 실패:', e.message);
  }

  // 3) 분기 재무제표 (매출액/영업이익)
  let revenue = null;
  let operatingProfit = null;
  try {
    const financeRes = await fetchWithTimeout(`https://m.stock.naver.com/api/stock/${code}/finance/quarter`, {
      headers: { 'User-Agent': MOBILE_USER_AGENT },
    });
    if (financeRes.ok) {
      const data = await financeRes.json();
      const titleList = data?.financeInfo?.trTitleList || [];
      const rowList = data?.financeInfo?.rowList || [];
      const periods = titleList.map((t) => t.title);

      function extractRow(label) {
        const row = rowList.find((r) => r.title === label);
        if (!row) return null;
        return titleList.map((t) => ({
          text: row.columns?.[t.key]?.value ?? '',
          isEstimate: t.isConsensus === 'Y',
        }));
      }

      const revenueCells = extractRow('매출액');
      const opCells = extractRow('영업이익');

      if (!revenueCells) {
        console.warn(
          `[진단] 분기 재무제표에서 "매출액" 행을 못 찾았습니다. 실제 행 제목들: ${rowList.map((r) => r.title).join(', ')}`
        );
      }

      revenue = summarizeQuarterlyGrowth(periods, revenueCells);
      operatingProfit = summarizeQuarterlyGrowth(periods, opCells);
    } else {
      console.warn(`[진단] 분기 재무제표 요청 실패: HTTP ${financeRes.status}`);
    }
  } catch (e) {
    console.warn('[진단] 분기 재무제표 조회 실패:', e.message);
  }

  return {
    currentPrice,
    changePct,
    targetPrice,
    fundamentals: { per, pbr, dividendYield, marketCap, revenue, operatingProfit },
  };
}

/**
 * Finnhub financials-reported(분기 원본 손익계산서)에서 매출/영업이익을 찾아
 * QoQ(직전 분기)·YoY(약 1년 전 분기, endDate 기준 매칭) 성장률을 계산.
 * XBRL concept명이 기업마다 달라 여러 후보를 순서대로 시도한다.
 */
async function fetchFinnhubFinancials(symbol, apiKey) {
  const url = `https://finnhub.io/api/v1/stock/financials-reported?symbol=${symbol}&freq=quarterly&token=${apiKey}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    console.warn(`[진단] financials-reported 요청 실패: HTTP ${res.status}`);
    return { revenue: null, operatingProfit: null };
  }
  const data = await res.json();
  const reports = data?.data || [];
  if (reports.length === 0) {
    console.warn('[진단] financials-reported 응답에 데이터가 없습니다.');
    return { revenue: null, operatingProfit: null };
  }

  // 실제 응답에서 concept 값은 "us-gaap_XXX" 형태로 네임스페이스 접두사가 붙어있다.
  // (Finnhub 실제 라이브 응답으로 확인된 형식 - 접두사 없이 비교하면 절대 안 걸림)
  const REVENUE_CONCEPTS = [
    'us-gaap_Revenues',
    'us-gaap_RevenueFromContractWithCustomerExcludingAssessedTax',
    'us-gaap_RevenueFromContractWithCustomerIncludingAssessedTax',
    'us-gaap_SalesRevenueNet',
  ];
  const OPERATING_INCOME_CONCEPTS = ['us-gaap_OperatingIncomeLoss'];

  function findValue(report, concepts) {
    const ic = report?.report?.ic || [];
    for (const concept of concepts) {
      const found = ic.find((row) => row.concept === concept);
      if (found && typeof found.value === 'number') return found.value;
    }
    return null;
  }

  /**
   * 미국 10-Q 손익계산서는 "회계연도 시작부터 누적"으로 보고되는 경우가 많다
   * (예: 2분기 보고서의 매출 = 1분기+2분기 누적). 그래서 같은 회계연도의
   * 직전 분기 누적치를 빼서 "이번 분기 단독" 실적으로 환산한다.
   * 1분기는 애초에 누적=단독이라 그대로 쓴다.
   */
  function getStandaloneValue(report, concepts) {
    const cumulative = findValue(report, concepts);
    if (cumulative === null) return null;
    if (!report.quarter || report.quarter <= 1) return cumulative;

    const priorQuarterReport = reports.find(
      (r) => r.year === report.year && r.quarter === report.quarter - 1
    );
    if (!priorQuarterReport) return null; // 직전 분기 보고서가 없으면 정확히 분리 불가

    const priorCumulative = findValue(priorQuarterReport, concepts);
    if (priorCumulative === null) return null;

    return cumulative - priorCumulative;
  }

  function findYoyReport(latestReport) {
    const latestEnd = new Date(latestReport.endDate);
    let best = null;
    let bestDiff = Infinity;
    for (const r of reports) {
      if (r === latestReport) continue;
      const diffDays = Math.abs((latestEnd - new Date(r.endDate)) / (1000 * 60 * 60 * 24) - 365);
      if (diffDays < 45 && diffDays < bestDiff) {
        best = r;
        bestDiff = diffDays;
      }
    }
    return best;
  }

  const latestReport = reports[0];
  const prevReport = reports[1] || null;
  const yoyReport = findYoyReport(latestReport);

  function buildMetric(concepts) {
    const latest = getStandaloneValue(latestReport, concepts);
    if (latest === null) return null;

    const qoqBase = prevReport ? getStandaloneValue(prevReport, concepts) : null;
    const yoyBase = yoyReport ? getStandaloneValue(yoyReport, concepts) : null;

    const qoq = qoqBase ? Number((((latest - qoqBase) / Math.abs(qoqBase)) * 100).toFixed(1)) : null;
    const yoy = yoyBase ? Number((((latest - yoyBase) / Math.abs(yoyBase)) * 100).toFixed(1)) : null;

    return {
      value: `$${(latest / 1e9).toFixed(1)}B`,
      yoy,
      qoq,
      period: `${latestReport.year} Q${latestReport.quarter || ''}`.trim(),
    };
  }

  if (!findValue(latestReport, REVENUE_CONCEPTS)) {
    console.warn('[진단] 매출 concept을 찾지 못했습니다. financials-reported 응답의 report.ic 배열을 직접 확인해주세요.');
  }

  return {
    revenue: buildMetric(REVENUE_CONCEPTS),
    operatingProfit: buildMetric(OPERATING_INCOME_CONCEPTS),
  };
}

function formatMarketCap(millions) {
  if (typeof millions !== 'number') return null;
  if (millions >= 1e6) return `$${(millions / 1e6).toFixed(2)}T`;
  if (millions >= 1e3) return `$${(millions / 1e3).toFixed(1)}B`;
  return `$${millions.toFixed(0)}M`;
}

async function fetchFinnhubTargetPrice(symbol) {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) throw new Error('FINNHUB_API_KEY 환경변수가 설정되지 않았습니다.');

  const base = 'https://finnhub.io/api/v1';
  // allSettled 사용: price-target이 시간초과/403 나더라도 quote·metric은 살아남도록
  const [ptResult, quoteResult, metricResult, financialsResult] = await Promise.allSettled([
    fetchWithTimeout(`${base}/stock/price-target?symbol=${symbol}&token=${apiKey}`),
    fetchWithTimeout(`${base}/quote?symbol=${symbol}&token=${apiKey}`),
    fetchWithTimeout(`${base}/stock/metric?symbol=${symbol}&metric=all&token=${apiKey}`),
    fetchFinnhubFinancials(symbol, apiKey),
  ]);

  if (quoteResult.status === 'rejected' || !quoteResult.value.ok) {
    const reason = quoteResult.status === 'rejected' ? quoteResult.reason.message : `HTTP ${quoteResult.value.status}`;
    throw new Error(`quote 요청 실패: ${reason}`);
  }
  if (metricResult.status === 'rejected' || !metricResult.value.ok) {
    const reason =
      metricResult.status === 'rejected' ? metricResult.reason.message : `HTTP ${metricResult.value.status}`;
    throw new Error(`metric 요청 실패: ${reason}`);
  }

  // price-target은 Finnhub 무료 플랜에서 제외되거나(403) 시간초과 날 수 있어, 이거 하나 때문에
  // 전체 요청이 죽지 않도록 별도로 처리하고 없으면 null로 반환한다.
  let pt = {};
  const ptOk = ptResult.status === 'fulfilled' && ptResult.value.ok;
  if (!ptOk) {
    const reason = ptResult.status === 'rejected' ? ptResult.reason.message : `HTTP ${ptResult.value.status}`;
    console.warn(`[진단] price-target 요청 실패 (${reason}) - Finnhub 무료 플랜에서 제외된 기능일 수 있습니다. 목표주가는 null로 표시됩니다.`);
  } else {
    pt = await ptResult.value.json();
  }

  const quote = await quoteResult.value.json();
  const metric = (await metricResult.value.json())?.metric || {};
  const financials =
    financialsResult.status === 'fulfilled' ? financialsResult.value : { revenue: null, operatingProfit: null };

  const hasTargetPrice = ptOk && pt.targetMean !== undefined && pt.targetMean !== null;

  return {
    currentPrice: typeof quote.c === 'number' ? quote.c : null,
    changePct: typeof quote.dp === 'number' ? quote.dp : null,
    targetPrice: hasTargetPrice
      ? {
          average: pt.targetMean ?? null,
          high: pt.targetHigh ?? null,
          low: pt.targetLow ?? null,
          opinionCount: pt.numberAnalysts ?? null,
          buyRatio: null,
        }
      : null,
    fundamentals: {
      per: typeof metric.peBasicExclExtraTTM === 'number' ? Number(metric.peBasicExclExtraTTM.toFixed(2)) : null,
      pbr: typeof metric.pbAnnual === 'number' ? Number(metric.pbAnnual.toFixed(2)) : null,
      dividendYield:
        typeof metric.dividendYieldIndicatedAnnual === 'number'
          ? Number(metric.dividendYieldIndicatedAnnual.toFixed(2))
          : null,
      marketCap: formatMarketCap(metric.marketCapitalization),
      revenue: financials.revenue,
      operatingProfit: financials.operatingProfit,
    },
  };
}

export default async function handler(req, res) {
  const query = req.query?.query;
  if (!query) {
    res.status(400).json({ error: 'query 파라미터가 필요합니다' });
    return;
  }

  try {
    const resolved = await resolveMarketAndCode(query);
    if (resolved.market === 'KR' && !resolved.code) {
      res.status(404).json({ error: '종목을 찾을 수 없습니다' });
      return;
    }

    const detail =
      resolved.market === 'KR'
        ? await fetchNaverTargetPrice(resolved.code)
        : await fetchFinnhubTargetPrice(resolved.code);

    const gap =
      detail.currentPrice && detail.targetPrice?.average
        ? (((detail.targetPrice.average - detail.currentPrice) / detail.currentPrice) * 100).toFixed(1) + '%'
        : null;

    res.status(200).json({
      query,
      market: resolved.market,
      code: resolved.code,
      currentPrice: detail.currentPrice,
      changePct: detail.changePct ?? null,
      targetPrice: detail.targetPrice ? { ...detail.targetPrice, gapFromCurrent: gap } : null,
      fundamentals: detail.fundamentals,
      lastUpdated: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: '목표주가 조회 실패, 잠시 후 재시도', detail: err.message });
  }
}
