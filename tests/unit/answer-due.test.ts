import { describe, expect, it } from "vitest";

import { formatDue } from "@/lib/format";
import { planSteps } from "@/lib/plans/progress";
import { canAnswer, missedRequests, similarHref, similarRegions } from "@/lib/products/answer-due";

const row = (id: string, status: string, over: object = {}) => ({ id, status, event_day: "2027-05-01", category_slug: "emcee", expired_at: null as string | null, ...over });

describe("답변 기한", () => {
  it("한국 시각으로, 정각이면 분을 적지 않고, 초는 버린다", () => {
    expect(formatDue("2027-01-04T02:00:00Z")).toBe("1월 4일 오전 11시");
    expect(formatDue("2027-01-04T09:20:59Z")).toBe("1월 4일 오후 6시 20분");
    expect(formatDue("2027-01-04T15:05:00Z")).toBe("1월 5일 오전 12시 5분");
  });
  it("기한이 지나면 답할 수 없고, 기한 정보가 없는 옛 DB에서는 막지 않는다", () => {
    const due = "2027-01-04T02:00:00Z";
    expect(canAnswer({ answer_due_at: due }, Date.parse(due) - 1)).toBe(true);
    expect(canAnswer({ answer_due_at: due }, Date.parse(due))).toBe(false);
    expect(canAnswer({}, Date.parse(due))).toBe(true);
  });
});

describe("비슷한 메이트", () => {
  it("같은 날짜, 직군, 지역으로 찾고 지역이 여럿이거나 전국이면 좁히지 않는다", () => {
    const r = { event_type_slug: "wedding", category_slug: "emcee", event_day: "2027-05-01" };
    expect(similarHref({ ...r, regions: ["서울"] })).toBe(`/providers?event=wedding&category=emcee&day=2027-05-01&region=${encodeURIComponent("서울")}`);
    expect(similarHref({ ...r, regions: ["서울", "경기"] })).toBe("/providers?event=wedding&category=emcee&day=2027-05-01");
    expect(similarRegions(["전국"])).toEqual([]);
    expect(similarRegions(null)).toEqual([]);
  });
  it("메이트가 거절한 것, 지난 행사, 이미 다시 잡은 직군은 알리지 않는다", () => {
    const x = { expired_at: "2027-01-04T02:00:00Z" };
    const ids = (rows: ReturnType<typeof row>[]) => missedRequests(rows, "2027-01-05").map((r) => r.id);
    expect(ids([row("a", "declined", x), row("b", "declined")])).toEqual(["a"]);
    expect(ids([row("a", "declined", { ...x, event_day: "2027-01-04" })])).toEqual([]);
    expect(ids([row("a", "declined", x), row("b", "requested")])).toEqual([]);
    expect(ids([row("a", "declined", x), row("b", "accepted", { category_slug: "singer" })])).toEqual(["a"]);
    expect(ids([row("a", "declined", x), row("b", "declined", { expired_at: "2027-01-05T02:00:00Z" })])).toEqual(["b"]); // 같은 날 같은 직군은 한 번만
  });
  it("확정한 뒤 메이트나 운영팀이 취소한 예약은 알리고, 내가 취소한 것은 알리지 않는다", () => {
    const c = (id: string, ended_by: string | null) => row(id, "cancelled", { ended_by, responded_at: "2027-01-04T02:00:00Z" });
    const ids = (r: ReturnType<typeof row>) => missedRequests([r], "2027-01-05").map((x) => x.id);
    expect([c("a", "provider"), c("b", "admin"), c("c", "customer"), c("d", "system"), c("e", null)].flatMap(ids)).toEqual(["a", "b"]);
  });
  it("행사 구성에서도 거절과 구분한다", () => {
    const plan = { created_at: "2027-01-01T00:00:00Z", items: [{ slug: "s" }] };
    const r = { id: "a", product_slug: "s", status: "declined" as const, requested_at: "2027-01-02T00:00:00Z", event_day: "2027-05-01" };
    expect(planSteps(plan, [{ ...r, expired_at: "2027-01-04T00:00:00Z" }])[0].expired).toBe(true);
    expect(planSteps(plan, [r])[0].expired).toBeUndefined();
  });
});
