/** 사람이 보는 브라우저가 아닌 것. 검색 로봇, 미리보기 수집기, 자동 점검 도구 */
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|kakaotalk-scrap|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|axios|node-fetch|okhttp|java\//i;
export const isBot = (agent: string | null) => !agent || agent.length < 20 || BOT.test(agent);

const MAX = 60; // 쿠키가 커지지 않게. 하루에 이보다 많이 보면 더 세지 않는다
/** 쿠키 모양: 2027-01-01|상품|상품. 오늘 처음 보는 상품이면 새 쿠키 값을, 이미 셌으면 null */
export function addSeen(cookie: string | undefined, slug: string, today: string): string | null {
  const [day, ...list] = (cookie ?? "").split("|");
  const seen = day === today ? list : [];
  return seen.includes(slug) || seen.length >= MAX ? null : [today, ...seen, slug].join("|");
}

export type ViewDay = { product_id: string; day: string; views: number };
/** 상품 하나의 최근 7일(날짜별, 본 사람이 없던 날은 0)과 30일 합계. 기록이 없으면 null */
export function viewSummary(rows: ViewDay[], productId: string, days: string[]): { week: { day: string; views: number }[]; week_total: number; month_total: number } | null {
  const mine = new Map(rows.filter((r) => r.product_id === productId).map((r) => [r.day, r.views]));
  if (mine.size === 0) return null;
  const week = days.map((day) => ({ day, views: mine.get(day) ?? 0 }));
  return { week, week_total: week.reduce((n, d) => n + d.views, 0), month_total: [...mine.values()].reduce((a, b) => a + b, 0) };
}
