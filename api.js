/* ===========================
   QQQ 데이터 레이어
   샘플 데이터 + Alpha Vantage API
   =========================== */

const QqqAPI = (() => {
  const API_BASE = 'https://www.alphavantage.co/query';
  const LOCAL_QQQ_URL = '/api/qqq';
  const YAHOO_CHART_URL = 'https://query1.finance.yahoo.com/v8/finance/chart/QQQ?range=1y&interval=1d';
  const CACHE_KEY = 'qqq_data_cache';
  const CACHE_EXPIRY = 60 * 1000; // 1분

  // --- Seeded PRNG for consistent sample data ---
  function createPRNG(seed) {
    let s = seed;
    return function () {
      s = (s * 16807 + 12345) % 2147483647;
      return (s & 0x7fffffff) / 0x7fffffff;
    };
  }

  // --- Gaussian random using Box-Muller ---
  function gaussianRandom(rng) {
    let u1 = rng();
    let u2 = rng();
    while (u1 === 0) u1 = rng();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  // --- QQQ 샘플 월말 기준 가격 (2024.01 ~ 2026.05) ---
  // 데모 모드에서만 사용하는 QQQ형 샘플 흐름입니다.
  const MONTHLY_ANCHORS = [
    { date: '2024-01-31', price: 421.18 },
    { date: '2024-02-29', price: 439.00 },
    { date: '2024-03-29', price: 444.01 },
    { date: '2024-04-30', price: 424.59 },
    { date: '2024-05-31', price: 451.55 },
    { date: '2024-06-28', price: 479.11 },
    { date: '2024-07-31', price: 471.06 },
    { date: '2024-08-30', price: 476.27 },
    { date: '2024-09-30', price: 488.07 },
    { date: '2024-10-31', price: 487.43 },
    { date: '2024-11-29', price: 509.74 },
    { date: '2024-12-31', price: 511.23 },
    { date: '2025-01-31', price: 520.80 },
    { date: '2025-02-28', price: 503.40 },
    { date: '2025-03-31', price: 481.90 },
    { date: '2025-04-30', price: 458.30 },
    { date: '2025-05-30', price: 488.60 },
    { date: '2025-06-30', price: 508.20 },
    { date: '2025-07-31', price: 516.50 },
    { date: '2025-08-29', price: 523.40 },
    { date: '2025-09-30', price: 536.80 },
    { date: '2025-10-31', price: 548.90 },
    { date: '2025-11-28', price: 542.70 },
    { date: '2025-12-31', price: 552.40 },
    { date: '2026-01-30', price: 565.20 },
    { date: '2026-02-27', price: 556.80 },
    { date: '2026-03-31', price: 531.50 },
    { date: '2026-04-30', price: 548.70 },
    { date: '2026-05-27', price: 562.10 },
  ];

  // --- 샘플 데이터 생성 (QQQ 가격대와 변동성에 맞춘 데모 데이터) ---
  function generateSampleData() {
    const rng = createPRNG(20240101);
    const data = [];

    // 시작 날짜: 2024-01-02 (첫 거래일)
    const startDate = new Date(2024, 0, 2);
    // 종료 날짜: 2026-05-27 (샘플 기준일)
    const endDate = new Date(2026, 4, 27);

    // 앵커 포인트를 날짜 인덱스로 변환
    const anchorMap = {};
    MONTHLY_ANCHORS.forEach(a => {
      anchorMap[a.date] = a.price;
    });

    // 날짜 범위 내 모든 거래일 생성
    const tradingDays = [];
    const cur = new Date(startDate);
    while (cur <= endDate) {
      const dow = cur.getDay();
      if (dow !== 0 && dow !== 6) {
        tradingDays.push(formatDate(new Date(cur)));
      }
      cur.setDate(cur.getDate() + 1);
    }

    // 앵커 사이를 보간하여 일별 목표 가격 생성
    const targetPrices = interpolatePrices(tradingDays, MONTHLY_ANCHORS);

    // 일별 데이터 생성 (목표 가격 주변에 현실적 노이즈 추가)
    let prevClose = targetPrices[0];

    for (let i = 0; i < tradingDays.length; i++) {
      const target = targetPrices[i];

      // 목표를 향한 자연스러운 가격 움직임 + 노이즈
      const noise = gaussianRandom(rng) * prevClose * 0.008;
      const pull = (target - prevClose) * 0.15; // 목표 가격으로 서서히 수렴
      let close = prevClose + pull + noise;

      // 가격은 항상 양수
      close = Math.max(close, 1);

      const dailyReturn = (close - prevClose) / prevClose;

      // 특수 급등/급락일 주입 (데모용 주요 변동일)
      const dateStr = tradingDays[i];
      const overrideReturn = getSpecialEventReturn(dateStr, rng);
      if (overrideReturn !== null) {
        close = prevClose * (1 + overrideReturn);
      }

      // OHLC 생성
      const open = prevClose + (close - prevClose) * (0.1 + rng() * 0.3);
      const intraVol = Math.abs(close - open) * (0.3 + rng() * 0.5) + prevClose * 0.005;
      const high = Math.max(open, close) + intraVol;
      const low = Math.max(Math.min(open, close) - intraVol, 0.5);

      // 거래량 (변동성 클수록 거래량 증가)
      const absReturn = Math.abs((close - prevClose) / prevClose);
      const baseVol = 42000000;
      const volMultiplier = 1 + absReturn * 10 + rng() * 0.5;
      const volume = Math.floor(baseVol * volMultiplier);

      data.push({
        time: dateStr,
        open: +open.toFixed(2),
        high: +high.toFixed(2),
        low: +low.toFixed(2),
        close: +close.toFixed(2),
        volume: volume,
      });

      prevClose = close;
    }

    return data;
  }

  // --- 앵커 포인트 사이 선형 보간 ---
  function interpolatePrices(tradingDays, anchors) {
    const prices = new Array(tradingDays.length);

    // 앵커를 tradingDays 인덱스에 매핑
    const anchorIndices = [];
    for (const anchor of anchors) {
      // 가장 가까운 거래일 찾기
      let bestIdx = 0;
      let bestDiff = Infinity;
      for (let i = 0; i < tradingDays.length; i++) {
        const diff = Math.abs(new Date(tradingDays[i]) - new Date(anchor.date));
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      anchorIndices.push({ index: bestIdx, price: anchor.price });
    }

    // 첫 앵커 이전
    for (let i = 0; i <= anchorIndices[0].index; i++) {
      prices[i] = anchorIndices[0].price;
    }

    // 앵커 사이 보간
    for (let a = 0; a < anchorIndices.length - 1; a++) {
      const start = anchorIndices[a];
      const end = anchorIndices[a + 1];
      const span = end.index - start.index;

      for (let i = start.index; i <= end.index; i++) {
        const t = span > 0 ? (i - start.index) / span : 0;
        // 로그 스케일 보간 (가격은 % 변동이므로)
        const logStart = Math.log(start.price);
        const logEnd = Math.log(end.price);
        prices[i] = Math.exp(logStart + (logEnd - logStart) * t);
      }
    }

    // 마지막 앵커 이후
    const lastAnchor = anchorIndices[anchorIndices.length - 1];
    for (let i = lastAnchor.index; i < tradingDays.length; i++) {
      prices[i] = lastAnchor.price;
    }

    return prices;
  }

  // --- 특수 이벤트 (데모용 주요 급등락) ---
  function getSpecialEventReturn(dateStr, rng) {
    const specialEvents = {
      // 2024년 주요 이벤트
      '2024-04-19': -0.045,
      '2024-07-24': -0.041,
      '2024-08-05': -0.052,
      '2024-11-06': 0.047,

      // 2025년 주요 이벤트
      '2025-02-24': -0.043,
      '2025-03-10': -0.051,
      '2025-04-03': -0.061,
      '2025-04-07': -0.069,
      '2025-04-09': 0.083,
      '2025-05-13': 0.052,

      // 2025년 하반기 및 2026년 변동
      '2025-09-09': 0.044,
      '2025-10-14': 0.048,
      '2026-03-13': -0.052,
      '2026-04-22': 0.047,
      '2026-05-26': 0.051,
    };

    return specialEvents[dateStr] || null;
  }

  // --- 날짜 포맷 (YYYY-MM-DD) ---
  function formatDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // --- Alpha Vantage API 호출 ---
  async function fetchFromAlphaVantage(apiKey, outputSize = 'compact') {
    const url = `${API_BASE}?function=TIME_SERIES_DAILY&symbol=QQQ&outputsize=${outputSize}&apikey=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`API 요청 실패: ${response.status}`);
    }

    const json = await response.json();

    // Rate limit 체크
    if (json['Note'] || json['Information']) {
      throw new Error('API 호출 한도에 도달했습니다. 잠시 후 다시 시도해주세요.');
    }

    if (json['Error Message']) {
      throw new Error('잘못된 심볼이거나 API 키입니다.');
    }

    const timeSeries = json['Time Series (Daily)'];
    if (!timeSeries) {
      throw new Error('데이터를 가져올 수 없습니다.');
    }

    // Alpha Vantage 데이터를 차트 형식으로 변환
    const data = Object.entries(timeSeries)
      .map(([date, values]) => ({
        time: date,
        open: parseFloat(values['1. open']),
        high: parseFloat(values['2. high']),
        low: parseFloat(values['3. low']),
        close: parseFloat(values['4. close']),
        volume: parseInt(values['5. volume']),
      }))
      .sort((a, b) => a.time.localeCompare(b.time));

    return data;
  }

  // --- Yahoo Finance 일봉 데이터 호출 (API 키 없이 사용) ---
  async function fetchFromYahooFinance() {
    let response = await fetch(LOCAL_QQQ_URL);
    if (!response.ok) {
      response = await fetch(YAHOO_CHART_URL);
    }

    if (!response.ok) {
      throw new Error(`Yahoo Finance 요청 실패: ${response.status}`);
    }

    const json = await response.json();
    const result = json?.chart?.result?.[0];
    const timestamps = result?.timestamp;
    const quote = result?.indicators?.quote?.[0];

    if (!result || !timestamps || !quote) {
      throw new Error('Yahoo Finance 데이터를 가져올 수 없습니다.');
    }

    const data = timestamps
      .map((timestamp, index) => {
        const open = quote.open?.[index];
        const high = quote.high?.[index];
        const low = quote.low?.[index];
        const close = quote.close?.[index];
        const volume = quote.volume?.[index];

        if ([open, high, low, close].some(value => value === null || value === undefined || Number.isNaN(value))) {
          return null;
        }

        return {
          time: new Date(timestamp * 1000).toISOString().slice(0, 10),
          open: +open.toFixed(2),
          high: +high.toFixed(2),
          low: +low.toFixed(2),
          close: +close.toFixed(2),
          volume: volume || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.time.localeCompare(b.time));

    const meta = result.meta || {};
    const currentPrice = Number(meta.regularMarketPrice);
    const dayHigh = Number(meta.regularMarketDayHigh);
    const dayLow = Number(meta.regularMarketDayLow);
    const volume = Number(meta.regularMarketVolume);

    const liveQuote = Number.isFinite(currentPrice) ? {
      price: currentPrice,
      high: Number.isFinite(dayHigh) ? dayHigh : null,
      low: Number.isFinite(dayLow) ? dayLow : null,
      volume: Number.isFinite(volume) ? volume : null,
      latestTradingDay: meta.regularMarketTime
        ? new Date(meta.regularMarketTime * 1000).toISOString().slice(0, 10)
        : data[data.length - 1]?.time,
    } : null;

    return { data, quote: liveQuote };
  }

  // --- 실시간 시세 조회 ---
  async function fetchQuote(apiKey) {
    const url = `${API_BASE}?function=GLOBAL_QUOTE&symbol=QQQ&apikey=${apiKey}`;

    const response = await fetch(url);
    if (!response.ok) throw new Error('시세 조회 실패');

    const json = await response.json();
    const quote = json['Global Quote'];

    if (!quote || !quote['05. price']) {
      throw new Error('시세 데이터를 가져올 수 없습니다.');
    }

    return {
      price: parseFloat(quote['05. price']),
      change: parseFloat(quote['09. change']),
      changePercent: parseFloat(quote['10. change percent']?.replace('%', '')),
      volume: parseInt(quote['06. volume']),
      previousClose: parseFloat(quote['08. previous close']),
      latestTradingDay: quote['07. latest trading day'],
    };
  }

  // --- 캐시 관리 ---
  function getCachedData() {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (!cached) return null;

      const parsed = JSON.parse(cached);
      const now = Date.now();

      if (now - parsed.timestamp > CACHE_EXPIRY) {
        localStorage.removeItem(CACHE_KEY);
        return null;
      }

      return parsed;
    } catch {
      return null;
    }
  }

  function setCachedData(data, quote = null, source = 'yahoo') {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({
        timestamp: Date.now(),
        data: data,
        quote: quote,
        source: source,
      }));
    } catch {
      // localStorage 용량 초과 시 무시
    }
  }

  // --- 데이터 통계 계산 ---
  function calculateStats(data, quote = null) {
    if (!data || data.length === 0) return null;

    const latest = data[data.length - 1];
    const previous = data.length > 1 ? data[data.length - 2] : latest;
    const currentPrice = quote?.price ?? latest.close;
    const todayHigh = quote?.high ?? latest.high;
    const todayLow = quote?.low ?? latest.low;
    const volume = quote?.volume ?? latest.volume;

    const change = currentPrice - previous.close;
    const changePercent = (change / previous.close) * 100;

    // 52주 고저 (약 250 거래일)
    const yearData = data.slice(-250);
    const high52w = Math.max(...yearData.map(d => d.high));
    const low52w = Math.min(...yearData.map(d => d.low));

    // 평균 거래량 (20일)
    const recentData = data.slice(-20);
    const avgVolume20 = recentData.reduce((sum, d) => sum + d.volume, 0) / recentData.length;

    return {
      currentPrice: currentPrice,
      previousClose: previous.close,
      change: change,
      changePercent: changePercent,
      todayOpen: latest.open,
      todayHigh: todayHigh,
      todayLow: todayLow,
      volume: volume,
      avgVolume20: Math.floor(avgVolume20),
      high52w: high52w,
      low52w: low52w,
      lastUpdated: quote?.latestTradingDay ?? latest.time,
    };
  }

  // --- 메인 데이터 가져오기 ---
  async function getData(apiKey = null, options = {}) {
    let data = null;
    let quote = null;
    let source = 'demo';
    const forceRefresh = options.forceRefresh === true;

    if (!forceRefresh) {
      const cached = getCachedData();
      if (cached?.data) {
        return {
          data: cached.data,
          source: cached.source || 'cache',
          stats: calculateStats(cached.data, cached.quote),
        };
      }
    }

    // 1. API 키가 있으면 Alpha Vantage 데이터 시도
    if (apiKey && apiKey !== 'demo') {
      try {
        data = await fetchFromAlphaVantage(apiKey);
        setCachedData(data, null, 'live');
        source = 'live';
      } catch (error) {
        console.warn('Alpha Vantage 호출 실패, Yahoo Finance로 대체:', error.message);
        data = null;
      }
    }

    // 2. API 키가 없거나 실패하면 Yahoo Finance 실제 QQQ 데이터 사용
    if (!data) {
      try {
        const yahooResult = await fetchFromYahooFinance();
        data = yahooResult.data;
        quote = yahooResult.quote;
        setCachedData(data, quote, 'yahoo');
        source = 'yahoo';
      } catch (error) {
        console.warn('Yahoo Finance 호출 실패, 샘플 데이터로 대체:', error.message);
      }
    }

    // 3. 최종 실패 시 샘플 데이터
    if (!data) {
      data = generateSampleData();
      source = 'demo';
    }

    return {
      data: data,
      source: source,
      stats: calculateStats(data, quote),
    };
  }

  // --- 공개 API ---
  return {
    getData,
    fetchQuote,
    fetchFromYahooFinance,
    calculateStats,
    generateSampleData,
    clearCache: () => localStorage.removeItem(CACHE_KEY),
  };
})();
