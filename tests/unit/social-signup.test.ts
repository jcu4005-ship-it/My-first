import { describe, expect, it } from "vitest";

import { cleanInvite } from "@/lib/auth/social";
import { socialSignupSchema } from "@/lib/validation/auth";

const ok = { nickname: "라운디손님", agreeTerms: "on", agreePrivacy: "on", confirmAge14: "on", agreeMarketing: "", inviteCode: "mate-1234" };

describe("간편 로그인 가입 확인", () => {
  it("올바른 입력은 통과하고 초대 코드는 대문자로", () => {
    const r = socialSignupSchema.safeParse(ok);
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.inviteCode).toBe("MATE-1234");
  });
  it("필수 동의가 없으면 막음", () => {
    for (const k of ["agreeTerms", "agreePrivacy", "confirmAge14"] as const) {
      expect(socialSignupSchema.safeParse({ ...ok, [k]: "" }).success, k).toBe(false);
    }
  });
  it("닉네임 규칙을 지킴", () => {
    expect(socialSignupSchema.safeParse({ ...ok, nickname: "a" }).success).toBe(false);
    expect(socialSignupSchema.safeParse({ ...ok, nickname: "관리자" }).success).toBe(false);
  });
  it("초대 코드 모양이 이상하면 비움", () => {
    expect(cleanInvite("mate-1234")).toBe("MATE-1234");
    expect(cleanInvite("../../x")).toBe("");
    expect(cleanInvite(undefined)).toBe("");
  });
});
