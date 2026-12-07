import { describe, expect, it } from "vitest";

import { creatorStep, type InviteInfo } from "@/lib/creators/progress";

const NOW = new Date("2026-12-07T00:00:00Z").getTime();
const ok: InviteInfo = { is_active: true, used_count: 0, max_uses: 1, expires_at: "2027-01-01T00:00:00Z" };

describe("메이트 지원자 초대 진행 단계", () => {
  it("초대도 가입도 없으면 표시 없음", () => expect(creatorStep(null, [], null, NOW)).toBeNull());
  it("쓸 수 있는 코드가 있으면 초대함", () => expect(creatorStep(null, [ok], null, NOW)?.label).toBe("초대함 (가입 전)"));
  it("만료·비활성·소진된 코드뿐이면 코드 만료", () => {
    expect(creatorStep(null, [{ ...ok, expires_at: "2026-12-01T00:00:00Z" }], null, NOW)?.label).toBe("초대 코드 만료");
    expect(creatorStep(null, [{ ...ok, is_active: false }], null, NOW)?.label).toBe("초대 코드 만료");
    expect(creatorStep(null, [{ ...ok, used_count: 1 }], null, NOW)?.label).toBe("초대 코드 만료");
  });
  it("가입했고 호스트 지원서가 없으면 가입함", () => expect(creatorStep("u1", [ok], null, NOW)?.group).toBe("joined"));
  it("호스트 지원서 상태를 따라감", () => {
    expect(creatorStep("u1", [], "draft", NOW)?.label).toBe("호스트 지원서 작성 중");
    expect(creatorStep("u1", [], "submitted", NOW)?.group).toBe("submitted");
    expect(creatorStep("u1", [], "reviewing", NOW)?.label).toBe("호스트 심사 중");
    expect(creatorStep("u1", [], "approved", NOW)?.label).toBe("호스트 승인");
    expect(creatorStep("u1", [], "rejected", NOW)?.label).toBe("호스트 반려");
  });
});
