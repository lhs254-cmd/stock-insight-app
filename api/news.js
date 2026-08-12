/**
 * GET /api/news?query={검색어}
 *
 * 국내: 네이버 금융 종목 뉴스 크롤링
 * 해외: NewsAPI everything 엔드포인트
 * 감성분석: Claude API (ANTHROPIC_API_KEY 있을 때만 동작, 없으면 sentiment: null)
 *
 * 필요한 환경변수 (Vercel 대시보드에 등록):
 *  - NEWSAPI_KEY
 *  - ANTHROPIC_API_KEY (선택, 감성분석용)
 *
 * 주의: 이 함수는 Claude 작업 환경 네트워크 제약으로 finance.naver.com / newsapi.org에
 * 실제 접속해 검증하지 못했습니다. 로컬에서 `vercel dev`로 먼저 확인해주세요.
 * 특히 네이버 크롤링은 비공식이라 table.type5 셀렉터가 실제와 다를 수 있습니다.
 */

import * as cheerio from 'cheerio';
import iconv from 'iconv-lite';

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

/**
 * 네이버 금융 구버전 페이지는 관례적으로 EUC-KR을 쓰지만, 페이지가 UTF-8로
 * 바뀌었을 가능성도 있어 EUC-KR 디코딩 결과에 한글이 정상적으로 안 보이면
 * UTF-8로 재시도한다. (실제 라이브 확인이 안 된 부분이라 방어적으로 처리)
 */
function decodeKoreanHtml(buffer) {
  const eucKr = iconv.decode(buffer, 'EUC-KR');
  const looksValid = /[가-힣]{2,}/.test(eucKr) && !eucKr.includes('\uFFFD');
  return looksValid ? eucKr : buffer.toString('utf-8');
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

// NewsAPI 검색은 이제 항상 티커 심볼을 쓰므로(아래 handler 참고), 영문 회사명 매핑은
// 더 이상 필요 없어져서 제거함.

async function resolveMarketAndCode(query) {
  const q = query.trim();
  if (/^\d{6}$/.test(q)) return { market: 'KR', code: q, name: q };

  if (/[가-힣]/.test(q)) {
    // 한글이어도 유명 미국 기업 이름이면 먼저 매핑 사전에서 찾는다 (예: "애플" → AAPL)
    const mappedTicker = KOREAN_NAME_TO_US_TICKER[q];
    if (mappedTicker) return { market: 'US', code: mappedTicker, name: q };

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
          if (/^\d{6}$/.test(item.code)) return { market: 'KR', code: item.code, name: item.name || q };
          return { market: 'US', code: item.code.toUpperCase(), name: item.name || q };
        }
        console.warn(`[진단] "${q}" 자동완성 결과가 비어있습니다. 응답 앞부분: ${JSON.stringify(data).slice(0, 200)}`);
      } else {
        console.warn(`[진단] "${q}" 자동완성 요청 실패: HTTP ${res.status}`);
      }
    } catch (e) {
      console.warn('[진단] 네이버 자동완성 실패:', e.message);
    }

    return { market: 'KR', code: null, name: q };
  }

  // 영문/숫자 입력: 짧고 공백 없는 형태면 이미 티커로 보고 바로 사용.
  // 회사명으로 보이면 Finnhub 심볼 검색으로 실제 티커+영문 공식명을 찾는다
  // (공식명을 찾으면 NewsAPI 검색 정확도도 함께 좋아진다).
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
          const best =
            results.find((r) => r.type === 'Common Stock' && !r.symbol.includes('.')) || results[0];
          if (best?.symbol) {
            return { market: 'US', code: best.symbol.toUpperCase(), name: best.description || q };
          }
        }
      } catch (e) {
        console.warn('[진단] Finnhub 심볼 검색 실패:', e.message);
      }
    }
  }

  return { market: 'US', code: q.toUpperCase(), name: q };
}

async function fetchNaverNews(code) {
  const url = `https://finance.naver.com/item/news_news.naver?code=${code}&page=&clusterId=`;
  const res = await fetchWithTimeout(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      // 이 페이지는 finance.naver.com의 종목 메인페이지 안 iframe으로 로드될 때만 응답을 주고,
      // 직접 접근하면 "뉴스 없음"으로 막는 것을 확인해 Referer를 실어 우회한다.
      Referer: `https://finance.naver.com/item/main.naver?code=${code}`,
    },
  });
  if (!res.ok) throw new Error(`네이버 뉴스 요청 실패: HTTP ${res.status}`);

  const buffer = Buffer.from(await res.arrayBuffer());
  const html = decodeKoreanHtml(buffer);
  const $ = cheerio.load(html);

  const articles = [];
  // 네이버 뉴스 목록 표 셀렉터 - 구조가 바뀌면 여기를 개발자도구로 확인 후 조정
  $('table.type5 tr').each((_, el) => {
    if (articles.length >= 5) return;
    const titleEl = $(el).find('td.title a');
    const title = titleEl.text().trim();
    if (!title) return;
    const source = $(el).find('td.info').text().trim();
    const date = $(el).find('td.date').text().trim();
    const href = titleEl.attr('href');
    articles.push({
      title,
      source: source || '네이버뉴스',
      publishedAt: date || null,
      url: href ? `https://finance.naver.com${href}` : null,
      summary: null,
    });
  });

  // table.type5 구조로 못 찾았으면, 실제로 확인된 a.tit 기준으로 재시도
  // (기사 링크 자체는 이미 완전한 URL, 언론사/날짜는 인접 요소에서 최선 추정)
  if (articles.length === 0) {
    $('a.tit').each((_, el) => {
      if (articles.length >= 5) return;
      const title = $(el).text().trim();
      const href = $(el).attr('href');
      if (!title || !href) return;

      const container = $(el).closest('li, tr, dd, div');
      const source =
        container.find('.press, .info, .writer').first().text().trim() || null;
      const date = container.find('.wdate, .date').first().text().trim() || null;

      articles.push({
        title,
        source: source || '네이버뉴스',
        publishedAt: date,
        url: href.startsWith('http') ? href : `https://finance.naver.com${href}`,
        summary: null,
      });
    });
  }

  if (articles.length === 0) {
    console.warn('[진단] table.type5, a.tit 둘 다에서 기사를 찾지 못했습니다. 실제 페이지 구조를 확인해주세요.');
  }

  return articles.slice(0, 5);
}

async function fetchNewsApi(query) {
  const apiKey = process.env.NEWSAPI_KEY;
  if (!apiKey) throw new Error('NEWSAPI_KEY 환경변수가 설정되지 않았습니다.');

  // sortBy=publishedAt만 쓰면 회사명이 우연히 들어간 PyPI/GitHub 패키지 공지 같은
  // 잡음까지 "최신순"이라는 이유로 섞여 들어온다. relevancy로 바꿔서 품질을 높인다.
  //
  // 참고: excludeDomains 파라미터를 API 요청에 직접 실었더니 무료 플랜에서 에러 없이
  // 결과가 통째로 0건(articles: [])으로 오는 현상이 있어(totalResults는 정상 표시)
  // 제거했다. 대신 응답을 받은 뒤 코드에서 걸러내는 방식으로 바꿔서, 플랜 제약과
  // 무관하게 항상 동작하도록 했다.
  const NOISE_DOMAINS = ['pypi.org', 'github.com', 'npmjs.com', 'readthedocs.io', 'rubygems.org'];

  // relevancy 정렬은 무료 플랜에서 결과가 극단적으로 적게 나오는 경우가 있음을
  // 실사용 테스트로 확인함 (totalResults는 수천인데 articles는 1건 등). publishedAt(최신순)은
  // 훨씬 많은 결과를 안정적으로 반환해서 이걸로 사용하고, 잡음 사이트는 아래에서 직접 거른다.
  const url =
    `https://newsapi.org/v2/everything?q=${encodeURIComponent(query)}` +
    `&language=en&sortBy=publishedAt&pageSize=10&apiKey=${apiKey}`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`NewsAPI 요청 실패: HTTP ${res.status}`);
  const data = await res.json();

  const filtered = (data.articles || []).filter((a) => {
    try {
      const host = new URL(a.url).hostname.replace(/^www\./, '');
      return !NOISE_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`));
    } catch {
      return true; // url 파싱 실패 시엔 그냥 통과시킨다
    }
  });

  if (filtered.length === 0) {
    console.warn(
      `[진단] NewsAPI "${query}" 검색 결과가 0건입니다. status: ${data.status}, totalResults: ${data.totalResults}, ` +
        `원본 articles 개수: ${data.articles?.length ?? 0}, code: ${data.code || '없음'}, message: ${data.message || '없음'}`
    );
  }

  return filtered.slice(0, 5).map((a) => ({
    title: a.title,
    source: a.source?.name || 'Unknown',
    publishedAt: a.publishedAt,
    url: a.url,
    summary: a.description || null,
  }));
}

/** Anthropic 키가 있으면 그걸, 없고 OpenAI 키만 있으면 그걸 써서 프롬프트를 실행한다. */
async function callLLM(prompt) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (anthropicKey) {
    const res = await fetchWithTimeout(
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': anthropicKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: 'claude-sonnet-4-6',
          max_tokens: 1500,
          messages: [{ role: 'user', content: prompt }],
        }),
      },
      15000 // 기사 5개 번역+감성분석이라 기본 6초로는 부족해서 늘림
    );
    if (!res.ok) {
      console.warn('[진단] Anthropic API 호출 실패:', res.status);
      return null;
    }
    const data = await res.json();
    return data?.content?.find((c) => c.type === 'text')?.text || '';
  }

  if (openaiKey) {
    const res = await fetchWithTimeout(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }],
          response_format: { type: 'json_object' },
        }),
      },
      15000 // 기사 5개 번역+감성분석이라 기본 6초로는 부족해서 늘림
    );
    if (!res.ok) {
      console.warn('[진단] OpenAI API 호출 실패:', res.status);
      return null;
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content || '';
  }

  return null; // 둘 다 없으면 감성분석/번역 비활성화
}

async function analyzeSentiment(articles, market) {
  if (articles.length === 0) return null;
  if (!process.env.ANTHROPIC_API_KEY && !process.env.OPENAI_API_KEY) return null;

  const needsTranslation = market === 'US';

  const prompt = needsTranslation
    ? `아래 영어 기사 제목/요약 목록에 대해 각각 (1) 자연스러운 한국어 제목 번역, (2) 해당 종목 투자자 관점에서 긍정/중립/부정 분류를 하고, 전체 종합 심리도 요약하라.
반드시 JSON만 출력하라 (설명, 전문, 코드블록 없이 순수 JSON만):
{"articles":[{"title":"...","titleKo":"자연스러운 한국어 번역 제목","sentiment":"positive|neutral|negative"}],"overallSentiment":"positive|neutral|negative","summary":"1문장 요약(한국어)"}

기사 목록:
${articles.map((a, i) => `${i + 1}. ${a.title}${a.summary ? ' - ' + a.summary : ''}`).join('\n')}`
    : `아래 기사 제목/요약 목록 각각에 대해 해당 종목 투자자 관점에서 긍정/중립/부정 중 하나로 분류하고, 전체 종합 심리를 요약하라.
반드시 JSON만 출력하라 (설명, 전문, 코드블록 없이 순수 JSON만):
{"articles":[{"title":"...","sentiment":"positive|neutral|negative"}],"overallSentiment":"positive|neutral|negative","summary":"1문장 요약"}

기사 목록:
${articles.map((a, i) => `${i + 1}. ${a.title}${a.summary ? ' - ' + a.summary : ''}`).join('\n')}`;

  try {
    const text = await callLLM(prompt);
    if (!text) return null;
    const clean = text.replace(/```json|```/g, '').trim();
    return JSON.parse(clean);
  } catch (e) {
    console.warn('[진단] 감성 분석/번역 처리 실패:', e.message);
    return null;
  }
}

export default async function handler(req, res) {
  const query = req.query?.query;
  if (!query) {
    res.status(400).json({ error: 'query 파라미터가 필요합니다' });
    return;
  }

  try {
    const resolved = await resolveMarketAndCode(query);

    let articles;
    if (resolved.market === 'KR') {
      if (!resolved.code) {
        res.status(404).json({ error: '종목을 찾을 수 없습니다' });
        return;
      }
      articles = await fetchNaverNews(resolved.code);
    } else {
      // 입력이 "애플"(한글)이든 "Apple"(영문명)이든 "AAPL"(티커)이든, 뉴스 검색은 항상
      // 티커 심볼로 통일한다. 실사용 테스트 결과 "Apple" 같은 일반명사보다 "AAPL" 같은
      // 티커로 검색해야 금융 뉴스에 더 정확히 걸리는 것을 확인했다 (일관성도 덤으로 챙김).
      articles = await fetchNewsApi(resolved.code);
    }

    const sentimentResult = await analyzeSentiment(articles, resolved.market);
    if (sentimentResult?.articles) {
      articles = articles.map((a, i) => ({
        ...a,
        sentiment: sentimentResult.articles[i]?.sentiment || 'neutral',
        titleKo: sentimentResult.articles[i]?.titleKo || null,
      }));
    }

    res.status(200).json({
      query,
      market: resolved.market,
      resolvedCode: resolved.code,
      resolvedName: resolved.name,
      articles,
      sentiment: sentimentResult
        ? { overall: sentimentResult.overallSentiment, summary: sentimentResult.summary }
        : null,
      fetchedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: '뉴스 조회 실패, 잠시 후 재시도', detail: err.message });
  }
}
