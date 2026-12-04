import type { MeetupCardData } from "./queries";

/** 띄어쓰기·대소문자 차이를 무시하고 비교 ("사진 클래스" = "사진클래스") */
function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, "");
}

export function normalizeQuery(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 40) : "";
}

/**
 * 프로그램 검색: 제목·요약·크리에이터 이름·직업·분야 이름·동네·장소 이름에서 찾음.
 * 여러 단어는 모두 들어 있어야 함 (예: "용산 사진").
 */
export function searchMeetups(
  list: MeetupCardData[],
  q: string,
  extra: { categoryName?: (slug: string) => string | undefined } = {},
): MeetupCardData[] {
  const terms = q.split(/\s+/).map(norm).filter(Boolean);
  if (!terms.length) return list;
  return list.filter((m) => {
    const hay = norm(
      [
        m.title,
        m.summary,
        m.host?.display_name,
        m.host?.occupation,
        extra.categoryName?.(m.category_slug),
        ...m.upcomingSessions.flatMap((s) => [s.area, s.venue_name]),
      ]
        .filter(Boolean)
        .join(" "),
    );
    return terms.every((t) => hay.includes(t));
  });
}

export type ListFilters = {
  free?: boolean;
  /** 자리가 남은 회차가 있는 것만 */
  seats?: boolean;
  /** week: 7일 안 · weekend: 이번 주말(토·일) */
  when?: "week" | "weekend";
  sort?: "date" | "price";
};

export function parseFilters(sp: { free?: string; seats?: string; when?: string; sort?: string }): ListFilters {
  return {
    free: sp.free === "1",
    seats: sp.seats === "1",
    when: sp.when === "week" || sp.when === "weekend" ? sp.when : undefined,
    sort: sp.sort === "price" ? "price" : undefined,
  };
}

const KST = 9 * 3600_000;
/** 한국 시간 기준 요일 (0=일 … 6=토) */
function kstWeekday(ms: number) {
  return new Date(ms + KST).getUTCDay();
}

/** 필터·정렬 적용. now는 테스트용으로 주입 */
export function filterMeetups(list: MeetupCardData[], f: ListFilters, now = Date.now()): MeetupCardData[] {
  const weekEnd = now + 7 * 86_400_000;
  const hasOpenSeat = (s: MeetupCardData["nextSession"]) => s.status === "open" && s.reserved_count < s.capacity;
  const inWhen = (iso: string) => {
    const t = Date.parse(iso);
    if (f.when === "week") return t <= weekEnd;
    if (f.when === "weekend") {
      const d = kstWeekday(t);
      return t <= now + 14 * 86_400_000 && (d === 0 || d === 6);
    }
    return true;
  };
  let out = list.filter((m) => {
    if (f.free && m.price > 0) return false;
    const sessions = m.upcomingSessions.length ? m.upcomingSessions : [m.nextSession];
    if (f.seats && !sessions.some(hasOpenSeat)) return false;
    if (f.when && !sessions.some((s) => inWhen(s.starts_at))) return false;
    return true;
  });
  if (f.sort === "price") out = [...out].sort((a, b) => a.price - b.price || a.nextSession.starts_at.localeCompare(b.nextSession.starts_at));
  return out;
}
