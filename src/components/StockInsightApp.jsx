import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Search,
  TrendingUp,
  TrendingDown,
  Minus,
  Newspaper,
  ExternalLink,
  ChevronDown,
  Loader2,
  Radio,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Mock 데이터                                                          */
/* 실제 서비스에서는 /api/news, /api/target-price 서버리스 함수가        */
/* 대체합니다. 이 프로토타입은 UI/UX 검증을 위한 목업 데이터입니다.        */
/* ------------------------------------------------------------------ */

const STOCK_DB = {
  "005930": {
    market: "KR",
    code: "005930",
    name: "삼성전자",
    currentPrice: 87400,
    changePct: 1.24,
    targetPrice: { average: 95000, high: 110000, low: 80000, opinionCount: 32, buyRatio: 84 },
    fundamentals: {
      per: 14.2, pbr: 1.3, dividendYield: 2.1, marketCap: "521조",
      period: "2026년 2분기",
      revenue: { value: "79.8조원", yoy: 12.4, qoq: 3.1 },
      operatingProfit: { value: "10.4조원", yoy: 41.2, qoq: 8.7 },
    },
    articles: [
      { title: "삼성전자, 2나노 파운드리 수율 개선…하반기 수주 기대감", source: "연합인포맥스", time: "12분 전", sentiment: "positive" },
      { title: "메모리 반도체 업황 반등…삼성전자 3분기 실적 상향 전망", source: "한국경제", time: "48분 전", sentiment: "positive" },
      { title: "외국인, 삼성전자 3거래일 연속 순매수 행진", source: "매일경제", time: "1시간 전", sentiment: "positive" },
      { title: "삼성전자 파운드리, 경쟁사 대비 가격 경쟁력 여전히 과제", source: "전자신문", time: "2시간 전", sentiment: "neutral" },
      { title: "美 반도체 관세 리스크, 삼성전자 실적 변수로", source: "서울경제", time: "3시간 전", sentiment: "negative" },
    ],
  },
  "035420": {
    market: "KR",
    code: "035420",
    name: "NAVER",
    currentPrice: 248500,
    changePct: -0.62,
    targetPrice: { average: 302111, high: 400000, low: 237000, opinionCount: 27, buyRatio: 81 },
    fundamentals: {
      per: 21.7, pbr: 2.4, dividendYield: 0.6, marketCap: "40.7조",
      period: "2026년 1분기",
      revenue: { value: "2.98조원", yoy: 16.3, qoq: 4.8 },
      operatingProfit: { value: "0.52조원", yoy: 7.2, qoq: -2.1 },
    },
    articles: [
      { title: "네이버, 글로벌 AI 팩토리 사업 발표…중장기 매출 20조 가이던스", source: "머니투데이", time: "9분 전", sentiment: "positive" },
      { title: "증권가, 네이버 목표주가 잇달아 상향…\"AI 전환 본격화\"", source: "이데일리", time: "35분 전", sentiment: "positive" },
      { title: "네이버웹툰 북미 트래픽 둔화 우려…성장 둔화 지적도", source: "디지털타임스", time: "1시간 전", sentiment: "negative" },
      { title: "네이버-카카오 커머스 경쟁 심화, 수수료 인하 압박", source: "아시아경제", time: "2시간 전", sentiment: "neutral" },
      { title: "네이버페이 결제액 분기 최대치 경신", source: "파이낸셜뉴스", time: "4시간 전", sentiment: "positive" },
    ],
  },
  AAPL: {
    market: "US",
    code: "AAPL",
    name: "Apple Inc.",
    currentPrice: 202.4,
    changePct: 0.38,
    targetPrice: { average: 231.5, high: 260, low: 190, opinionCount: 41, buyRatio: 76 },
    fundamentals: {
      per: 31.2, pbr: 48.6, dividendYield: 0.4, marketCap: "$3.08T",
      period: "FY26 Q3",
      revenue: { value: "$94.9B", yoy: 6.1, qoq: 2.3 },
      operatingProfit: { value: "$28.2B", yoy: 8.4, qoq: 1.1 },
    },
    articles: [
      { title: "Apple's on-device AI push gains analyst confidence ahead of iPhone cycle", source: "Bloomberg", time: "18m ago", sentiment: "positive" },
      { title: "Services revenue hits record as App Store growth accelerates", source: "Reuters", time: "52m ago", sentiment: "positive" },
      { title: "Supply chain checks point to steady iPhone demand in China", source: "CNBC", time: "1h ago", sentiment: "neutral" },
      { title: "Regulatory scrutiny over App Store fees resurfaces in EU", source: "Financial Times", time: "3h ago", sentiment: "negative" },
      { title: "Apple explores expanded Vision Pro enterprise partnerships", source: "The Verge", time: "5h ago", sentiment: "neutral" },
    ],
  },
  TSLA: {
    market: "US",
    code: "TSLA",
    name: "Tesla, Inc.",
    currentPrice: 268.9,
    changePct: -2.15,
    targetPrice: { average: 289.4, high: 500, low: 120, opinionCount: 38, buyRatio: 47 },
    fundamentals: {
      per: 68.4, pbr: 12.1, dividendYield: 0, marketCap: "$862B",
      period: "FY26 Q2",
      revenue: { value: "$22.5B", yoy: -7.3, qoq: -3.5 },
      operatingProfit: { value: "$1.6B", yoy: -22.1, qoq: -9.8 },
    },
    articles: [
      { title: "Tesla deliveries miss estimates as EV demand cools in key markets", source: "Reuters", time: "22m ago", sentiment: "negative" },
      { title: "Robotaxi rollout timeline pushed again, analysts split on impact", source: "Bloomberg", time: "1h ago", sentiment: "negative" },
      { title: "Energy storage segment posts record quarterly deployment", source: "CNBC", time: "2h ago", sentiment: "positive" },
      { title: "Price cuts weigh on margins despite volume gains in China", source: "WSJ", time: "3h ago", sentiment: "neutral" },
      { title: "Musk reaffirms FSD v13 wide release timeline at investor call", source: "Electrek", time: "6h ago", sentiment: "neutral" },
    ],
  },
};

const QUICK_PICKS = [
  { label: "삼성전자", key: "005930" },
  { label: "NAVER", key: "035420" },
  { label: "AAPL", key: "AAPL" },
  { label: "TSLA", key: "TSLA" },
];

const TICKER_TAPE = [
  { key: "005930", label: "005930", price: "87,400", pct: 1.24 },
  { key: "035420", label: "NAVER", price: "248,500", pct: -0.62 },
  { key: "000660", label: "SK하이닉스", price: "212,000", pct: 2.87 },
  { key: "AAPL", label: "AAPL", price: "202.40", pct: 0.38 },
  { key: "TSLA", label: "TSLA", price: "268.90", pct: -2.15 },
  { key: "NVDA", label: "NVDA", price: "178.22", pct: 1.05 },
];

/* ------------------------------------------------------------------ */
/* 유틸                                                                 */
/* ------------------------------------------------------------------ */

function resolveQuery(raw) {
  const q = raw.trim();
  if (!q) return null;
  if (STOCK_DB[q]) return STOCK_DB[q];
  const upper = q.toUpperCase();
  if (STOCK_DB[upper]) return STOCK_DB[upper];
  const byName = Object.values(STOCK_DB).find(
    (s) => s.name.includes(q) || s.name.toLowerCase().includes(q.toLowerCase())
  );
  if (byName) return byName;

  // 등록되지 않은 검색어 → 입력값 기반 결정론적 목업 생성 (데모 목적)
  const isKR = /[가-힣]/.test(q) || /^\d{6}$/.test(q);
  const seed = Array.from(q).reduce((a, c) => a + c.charCodeAt(0), 0);
  const rand = (min, max) => min + ((seed * 97) % (max - min));
  const base = isKR ? 50000 + rand(0, 40000) : 80 + rand(0, 120);
  const pct = ((seed % 400) - 200) / 100;
  const targetAvg = Math.round(base * (1 + (10 + (seed % 15)) / 100));
  return {
    market: isKR ? "KR" : "US",
    code: isKR ? "000000" : q.toUpperCase(),
    name: q,
    currentPrice: Math.round(base * 100) / 100,
    changePct: Math.round(pct * 100) / 100,
    targetPrice: {
      average: targetAvg,
      high: Math.round(targetAvg * 1.15),
      low: Math.round(targetAvg * 0.85),
      opinionCount: 6 + (seed % 20),
      buyRatio: 50 + (seed % 45),
    },
    fundamentals: {
      per: 10 + (seed % 25),
      pbr: 1 + (seed % 5),
      dividendYield: seed % 4,
      marketCap: isKR ? `${5 + (seed % 90)}조` : `$${10 + (seed % 200)}B`,
      period: isKR ? "2026년 2분기" : "FY26 Q2",
      revenue: {
        value: isKR ? `${1 + (seed % 20)}조원` : `$${1 + (seed % 20)}B`,
        yoy: ((seed % 40) - 15),
        qoq: ((seed % 20) - 8),
      },
      operatingProfit: {
        value: isKR ? `${0.1 + (seed % 5)}조원` : `$${0.1 + (seed % 5)}B`,
        yoy: ((seed % 60) - 25),
        qoq: ((seed % 30) - 12),
      },
    },
    articles: [
      { title: `${q} 관련 업계 재편 소식에 시장 관심 집중`, source: "데모뉴스", time: "방금 전", sentiment: "neutral" },
      { title: `${q}, 신규 사업 확장 발표…투자자 반응은 엇갈려`, source: "데모경제", time: "20분 전", sentiment: "positive" },
      { title: `애널리스트 코멘트: ${q} 밸류에이션 부담 지적`, source: "데모투자", time: "1시간 전", sentiment: "negative" },
      { title: `${q} 관련 공급망 이슈 점검`, source: "데모타임스", time: "2시간 전", sentiment: "neutral" },
      { title: `${q}, 컨퍼런스콜에서 중장기 전략 공유`, source: "데모비즈", time: "4시간 전", sentiment: "positive" },
    ],
  };
}

function sentimentMeta(s) {
  if (s === "positive") return { label: "긍정", color: "var(--up)" };
  if (s === "negative") return { label: "부정", color: "var(--down)" };
  return { label: "중립", color: "var(--muted)" };
}

function currency(v, market) {
  if (v == null) return "-";
  if (market === "US") return `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  return `${Math.round(v).toLocaleString("ko-KR")}원`;
}

/* ------------------------------------------------------------------ */
/* 메인 컴포넌트                                                        */
/* ------------------------------------------------------------------ */

export default function StockInsightApp() {
  const [query, setQuery] = useState("");
  const [activeKey, setActiveKey] = useState("005930");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(STOCK_DB["005930"]);
  const [usingMock, setUsingMock] = useState(true);
  const debounceRef = useRef(null);

  // null/undefined인 실제 API 값은 목업 값으로 대체 (아직 구현되지 않은 필드 보호용)

  const runSearch = (raw) => {
    const fallback = resolveQuery(raw);
    if (!fallback) return;
    setLoading(true);
    window.clearTimeout(debounceRef.current);

    debounceRef.current = window.setTimeout(async () => {
      try {
        const [newsRes, priceRes] = await Promise.all([
          fetch(`/api/news?query=${encodeURIComponent(raw)}`),
          fetch(`/api/target-price?query=${encodeURIComponent(raw)}`),
        ]);
        if (!newsRes.ok || !priceRes.ok) throw new Error("API 미연결");

        const news = await newsRes.json();
        const price = await priceRes.json();

        setData({
          market: news.market || fallback.market,
          code: news.resolvedCode || price.code || fallback.code,
          name: news.resolvedName || fallback.name,
          // API 호출 자체는 성공했으므로, 개별 값이 없으면(null) mock으로 채우지 않고
          // 그대로 "데이터 없음" 상태로 보여준다 (실제로 해당 소스에 없을 수 있음).
          currentPrice: price.currentPrice ?? null,
          changePct: price.changePct ?? null,
          targetPrice: price.targetPrice || null,
          fundamentals: {
            per: price.fundamentals?.per ?? null,
            pbr: price.fundamentals?.pbr ?? null,
            dividendYield: price.fundamentals?.dividendYield ?? null,
            marketCap: price.fundamentals?.marketCap ?? null,
            period: price.fundamentals?.revenue?.period || null,
            revenue: price.fundamentals?.revenue || null,
            operatingProfit: price.fundamentals?.operatingProfit || null,
          },
          // API 호출 자체는 성공했으므로, 기사가 0건이어도 mock으로 채우지 않고
          // 빈 배열 그대로 둔다 (화면에서 "관련 기사를 찾지 못했습니다"로 정직하게 표시).
          articles: (news.articles || []).map((a) => ({
            title: a.titleKo || a.title,
            originalTitle: a.titleKo ? a.title : null,
            source: a.source,
            time: a.publishedAt || "",
            sentiment: a.sentiment || "neutral",
            url: a.url || null,
          })),
        });
        setUsingMock(false);
      } catch (e) {
        // /api가 아직 배포되지 않았거나 응답 실패 시 목업으로 폴백 (프로토타입 단계에서 정상)
        setData(fallback);
        setUsingMock(true);
      }
      setActiveKey(fallback.code);
      setLoading(false);
    }, 420);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (query.trim()) runSearch(query);
  };

  const sentimentCounts = useMemo(() => {
    const c = { positive: 0, neutral: 0, negative: 0 };
    data.articles.forEach((a) => (c[a.sentiment] += 1));
    return c;
  }, [data]);

  const total = data.articles.length;
  const score =
    total === 0
      ? 50
      : Math.round(((sentimentCounts.positive - sentimentCounts.negative) / total) * 50 + 50); // 0~100
  const overallLabel = score >= 60 ? "긍정 우세" : score <= 40 ? "부정 우세" : "중립";
  const overallColor = score >= 60 ? "var(--up)" : score <= 40 ? "var(--down)" : "var(--muted)";

  const gap =
    data.currentPrice && data.targetPrice?.average
      ? (((data.targetPrice.average - data.currentPrice) / data.currentPrice) * 100).toFixed(1)
      : null;

  return (
    <div className="si-root">
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap');

        .si-root {
          --bg: #0B0E14;
          --surface: #141A24;
          --surface-2: #1B2230;
          --border: #262E3D;
          --text: #E8EBF1;
          --muted: #8891A5;
          --up: #F5455C;
          --down: #3E8BFF;
          --gold: #E8B93F;
          min-height: 100%;
          background: var(--bg);
          color: var(--text);
          font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Pretendard", sans-serif;
        }
        .si-display { font-family: "Space Grotesk", -apple-system, sans-serif; }
        .si-mono { font-family: "IBM Plex Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; }

        .si-tape-track {
          display: flex;
          width: max-content;
          animation: si-scroll 26s linear infinite;
        }
        @keyframes si-scroll {
          from { transform: translateX(0); }
          to { transform: translateX(-50%); }
        }
        .si-card {
          background: var(--surface);
          border: 1px solid var(--border);
          border-radius: 14px;
        }
        .si-chip {
          border: 1px solid var(--border);
          background: var(--surface-2);
          color: var(--text);
          transition: border-color .15s ease, transform .1s ease;
        }
        .si-chip:hover { border-color: var(--gold); transform: translateY(-1px); }
        .si-input {
          background: var(--surface-2);
          border: 1px solid var(--border);
          color: var(--text);
        }
        .si-input:focus { outline: none; border-color: var(--gold); }
        .si-article {
          border-bottom: 1px solid var(--border);
          transition: background .15s ease;
        }
        .si-article:last-child { border-bottom: none; }
        .si-article:hover { background: var(--surface-2); }
        .si-gauge-track {
          background: var(--surface-2);
          border: 1px solid var(--border);
          overflow: hidden;
        }
        .si-accordion summary { cursor: pointer; list-style: none; }
        .si-accordion summary::-webkit-details-marker { display: none; }
        @media (prefers-reduced-motion: reduce) {
          .si-tape-track { animation: none; }
        }
      `}</style>

      {/* 티커 테이프 (신호 요소) */}
      <div className="border-b" style={{ borderColor: "var(--border)", background: "var(--surface)" }}>
        <div className="overflow-hidden py-2">
          <div className="si-tape-track si-mono text-xs">
            {[...TICKER_TAPE, ...TICKER_TAPE].map((t, i) => (
              <span key={i} className="flex items-center gap-1.5 px-4 whitespace-nowrap">
                <span style={{ color: "var(--muted)" }}>{t.label}</span>
                <span>{t.price}</span>
                <span
                  className="flex items-center gap-0.5"
                  style={{ color: t.pct >= 0 ? "var(--up)" : "var(--down)" }}
                >
                  {t.pct >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                  {t.pct >= 0 ? "+" : ""}
                  {t.pct}%
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-5 py-8 md:py-10">
        {/* 헤더 */}
        <div className="flex items-center gap-2 mb-1">
          <Radio size={16} style={{ color: usingMock ? "var(--muted)" : "var(--up)" }} />
          <span className="si-mono text-xs tracking-wider" style={{ color: "var(--muted)" }}>
            {usingMock ? "PROTOTYPE · MOCK DATA (API 미연결)" : "LIVE · /api 연동됨"}
          </span>
        </div>
        <h1 className="si-display text-3xl md:text-4xl font-semibold mb-2">종목별 인사이트</h1>
        <p className="mb-6" style={{ color: "var(--muted)" }}>
          종목명 또는 코드를 입력하면 관련 기사, 목표주가 컨센서스, 핵심 재무 지표를 한 번에 확인합니다.
        </p>

        {/* 검색 */}
        <form onSubmit={handleSubmit} className="flex gap-2 mb-3">
          <div className="relative flex-1">
            <Search
              size={18}
              className="absolute left-3.5 top-1/2 -translate-y-1/2"
              style={{ color: "var(--muted)" }}
            />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="예: 삼성전자, 005930, AAPL, Tesla..."
              className="si-input w-full rounded-xl pl-10 pr-4 py-3 text-sm"
            />
          </div>
          <button
            type="submit"
            className="si-display rounded-xl px-5 py-3 text-sm font-semibold"
            style={{ background: "var(--gold)", color: "#1A1300" }}
          >
            조회
          </button>
        </form>

        <div className="flex flex-wrap gap-2 mb-8">
          {QUICK_PICKS.map((p) => (
            <button
              key={p.key}
              onClick={() => runSearch(p.key)}
              className={`si-chip rounded-full px-3.5 py-1.5 text-xs ${
                activeKey === p.key ? "" : ""
              }`}
              style={activeKey === p.key ? { borderColor: "var(--gold)" } : {}}
            >
              {p.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center gap-2 py-24 justify-center" style={{ color: "var(--muted)" }}>
            <Loader2 size={18} className="animate-spin" />
            <span className="si-mono text-sm">조회 중...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_360px] gap-6">
            {/* 뉴스 리스트 */}
            <div className="si-card overflow-hidden order-2 md:order-1">
              <div className="flex items-center gap-2 px-5 py-4" style={{ borderBottom: "1px solid var(--border)" }}>
                <Newspaper size={16} style={{ color: "var(--gold)" }} />
                <h2 className="si-display text-sm font-semibold">관련 기사 {data.articles.length}건</h2>
              </div>
              {data.articles.length === 0 && (
                <div className="px-5 py-10 text-center">
                  <p className="si-mono text-sm" style={{ color: "var(--muted)" }}>
                    관련 기사를 찾지 못했습니다.
                  </p>
                </div>
              )}
              {data.articles.map((a, i) => {
                const sm = sentimentMeta(a.sentiment);
                return (
                  <a
                    key={i}
                    href={a.url || "#"}
                    target={a.url ? "_blank" : undefined}
                    rel={a.url ? "noopener noreferrer" : undefined}
                    onClick={(e) => {
                      if (!a.url) e.preventDefault(); // mock 데이터라 실제 링크가 없을 때만 막음
                    }}
                    className="si-article flex items-start justify-between gap-4 px-5 py-4"
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm leading-snug mb-1">{a.title}</p>
                      {a.originalTitle && (
                        <p className="si-mono text-xs mb-1.5" style={{ color: "var(--muted)" }}>
                          {a.originalTitle}
                        </p>
                      )}
                      <div className="flex items-center gap-2 si-mono text-xs" style={{ color: "var(--muted)" }}>
                        <span>{a.source}</span>
                        <span>·</span>
                        <span>{a.time}</span>
                        <span
                          className="ml-1 rounded px-1.5 py-0.5"
                          style={{ background: "var(--surface-2)", color: sm.color }}
                        >
                          {sm.label}
                        </span>
                      </div>
                    </div>
                    <ExternalLink size={14} style={{ color: "var(--muted)" }} className="mt-1 shrink-0" />
                  </a>
                );
              })}
            </div>

            {/* 사이드바: 목표주가 / 재무지표 / 심리게이지 */}
            <div className="flex flex-col gap-5 order-1 md:order-2">
              {/* 종목 헤더 카드 */}
              <div className="si-card px-5 py-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="si-display text-lg font-semibold">{data.name}</h3>
                      <span
                        className="si-mono text-[10px] rounded px-1.5 py-0.5"
                        style={{ background: "var(--surface-2)", color: "var(--muted)" }}
                      >
                        {data.market === "KR" ? "🇰🇷 KR" : "🇺🇸 US"}
                      </span>
                    </div>
                    <p className="si-mono text-xs mt-0.5" style={{ color: "var(--muted)" }}>
                      {data.code}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="si-mono text-lg font-semibold">{currency(data.currentPrice, data.market)}</p>
                    {data.changePct != null ? (
                      <p
                        className="si-mono text-xs flex items-center gap-1 justify-end"
                        style={{ color: data.changePct >= 0 ? "var(--up)" : "var(--down)" }}
                      >
                        {data.changePct >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                        {data.changePct >= 0 ? "+" : ""}
                        {data.changePct}%
                      </p>
                    ) : (
                      <p className="si-mono text-xs" style={{ color: "var(--muted)" }}>
                        -
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* 목표주가 컨센서스 */}
              <div className="si-card px-5 py-4">
                <h3 className="si-display text-sm font-semibold mb-3">목표주가 컨센서스</h3>
                {data.targetPrice?.average == null ? (
                  <p className="si-mono text-xs" style={{ color: "var(--muted)" }}>
                    {usingMock
                      ? "-"
                      : "컨센서스 데이터 없음 (해당 종목/데이터 소스 플랜에서 제공되지 않음)"}
                  </p>
                ) : (
                  <>
                    <div className="flex items-baseline gap-2 mb-1">
                      <span className="si-mono text-2xl font-semibold" style={{ color: "var(--gold)" }}>
                        {currency(data.targetPrice.average, data.market)}
                      </span>
                      {gap !== null && (
                        <span
                          className="si-mono text-xs"
                          style={{ color: Number(gap) >= 0 ? "var(--up)" : "var(--down)" }}
                        >
                          {Number(gap) >= 0 ? "+" : ""}
                          {gap}%
                        </span>
                      )}
                    </div>
                    <p className="si-mono text-xs mb-3" style={{ color: "var(--muted)" }}>
                      {data.targetPrice.opinionCount != null
                        ? `증권사 ${data.targetPrice.opinionCount}곳 평균`
                        : "증권사 평균"}
                      {data.targetPrice.buyRatio != null ? ` · 매수의견 ${data.targetPrice.buyRatio}%` : ""}
                    </p>
                    {(data.targetPrice.low != null || data.targetPrice.high != null) && (
                      <div className="flex justify-between si-mono text-xs mb-4" style={{ color: "var(--muted)" }}>
                        <span>최저 {currency(data.targetPrice.low, data.market)}</span>
                        <span>최고 {currency(data.targetPrice.high, data.market)}</span>
                      </div>
                    )}
                    {usingMock && (
                      <details className="si-accordion">
                        <summary className="flex items-center gap-1 text-xs" style={{ color: "var(--muted)" }}>
                          <ChevronDown size={13} />
                          증권사별 목표주가 보기
                        </summary>
                        <div className="mt-2 space-y-1.5">
                          {["미래에셋증권", "한국투자증권", "NH투자증권", "삼성증권"].map((firm, i) => (
                            <div key={firm} className="flex justify-between si-mono text-xs">
                              <span style={{ color: "var(--muted)" }}>{firm}</span>
                              <span>
                                {currency(
                                  Math.round(data.targetPrice.average * (1 + (i - 1.5) * 0.03)),
                                  data.market
                                )}
                              </span>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </>
                )}
              </div>

              {/* 핵심 재무 지표 */}
              <div className="si-card px-5 py-4">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="si-display text-sm font-semibold">핵심 재무 지표</h3>
                  <span className="si-mono text-[10px]" style={{ color: "var(--muted)" }}>
                    {data.fundamentals.period}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 si-mono text-sm mb-4">
                  <div>
                    <p className="text-xs mb-0.5" style={{ color: "var(--muted)" }}>PER</p>
                    <p style={data.fundamentals.per == null ? { color: "var(--muted)" } : undefined}>
                      {data.fundamentals.per != null ? `${data.fundamentals.per}배` : "데이터 없음"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-0.5" style={{ color: "var(--muted)" }}>PBR</p>
                    <p style={data.fundamentals.pbr == null ? { color: "var(--muted)" } : undefined}>
                      {data.fundamentals.pbr != null ? `${data.fundamentals.pbr}배` : "데이터 없음"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-0.5" style={{ color: "var(--muted)" }}>배당수익률</p>
                    <p style={data.fundamentals.dividendYield == null ? { color: "var(--muted)" } : undefined}>
                      {data.fundamentals.dividendYield != null ? `${data.fundamentals.dividendYield}%` : "데이터 없음"}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs mb-0.5" style={{ color: "var(--muted)" }}>시가총액</p>
                    <p style={data.fundamentals.marketCap == null ? { color: "var(--muted)" } : undefined}>
                      {data.fundamentals.marketCap ?? "데이터 없음"}
                    </p>
                  </div>
                </div>

                <div style={{ borderTop: "1px solid var(--border)" }} className="pt-3 space-y-3">
                  {[
                    { label: "매출액", d: data.fundamentals.revenue },
                    { label: "영업이익", d: data.fundamentals.operatingProfit },
                  ].map((row) =>
                    row.d ? (
                      <div key={row.label} className="flex items-center justify-between">
                        <div>
                          <p className="text-xs mb-0.5" style={{ color: "var(--muted)" }}>{row.label}</p>
                          <p className="si-mono text-sm">{row.d.value}</p>
                        </div>
                        <div className="flex gap-1.5 si-mono text-xs">
                          {row.d.yoy != null && (
                            <span
                              className="rounded px-1.5 py-0.5"
                              style={{
                                background: "var(--surface-2)",
                                color: row.d.yoy >= 0 ? "var(--up)" : "var(--down)",
                              }}
                            >
                              전년比 {row.d.yoy >= 0 ? "+" : ""}{row.d.yoy}%
                            </span>
                          )}
                          {row.d.qoq != null && (
                            <span
                              className="rounded px-1.5 py-0.5"
                              style={{
                                background: "var(--surface-2)",
                                color: row.d.qoq >= 0 ? "var(--up)" : "var(--down)",
                              }}
                            >
                              전분기比 {row.d.qoq >= 0 ? "+" : ""}{row.d.qoq}%
                            </span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div key={row.label} className="flex items-center justify-between">
                        <p className="text-xs" style={{ color: "var(--muted)" }}>{row.label}</p>
                        <p className="si-mono text-xs" style={{ color: "var(--muted)" }}>데이터 없음</p>
                      </div>
                    )
                  )}
                </div>
              </div>

              {/* 뉴스 심리 게이지 (시그니처 요소) */}
              <div className="si-card px-5 py-4">
                <h3 className="si-display text-sm font-semibold mb-3">뉴스 심리 게이지</h3>
                <div className="flex items-center justify-between mb-2">
                  <span className="si-mono text-xs" style={{ color: "var(--muted)" }}>
                    종합 심리
                  </span>
                  <span className="si-mono text-xs font-semibold" style={{ color: overallColor }}>
                    {overallLabel}
                  </span>
                </div>
                <div className="si-gauge-track h-2.5 rounded-full flex mb-3">
                  {["positive", "neutral", "negative"].map((s) => {
                    const pct = total === 0 ? 0 : (sentimentCounts[s] / total) * 100;
                    if (pct === 0) return null;
                    const sm = sentimentMeta(s);
                    return (
                      <div
                        key={s}
                        style={{ width: `${pct}%`, background: sm.color }}
                        className="h-full first:rounded-l-full last:rounded-r-full"
                      />
                    );
                  })}
                </div>
                <div className="flex items-center justify-between si-mono text-xs" style={{ color: "var(--muted)" }}>
                  <span style={{ color: "var(--up)" }}>긍정 {sentimentCounts.positive}</span>
                  <span>중립 {sentimentCounts.neutral}</span>
                  <span style={{ color: "var(--down)" }}>부정 {sentimentCounts.negative}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <p className="si-mono text-xs mt-8 text-center" style={{ color: "var(--muted)" }}>
          {usingMock
            ? "모든 수치는 UI 검증을 위한 목업 데이터이며 실제 시세·컨센서스와 무관합니다."
            : "일부 항목(매출/영업이익, 등락률)은 아직 목업이며 나머지는 /api 실제 응답입니다."}
        </p>
      </div>
    </div>
  );
}
