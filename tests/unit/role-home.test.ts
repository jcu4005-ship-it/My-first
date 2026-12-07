import { describe, expect, it } from "vitest";

import { roleHome } from "@/lib/auth/role-home";

describe("roleHome: 로그인 직후 역할별 첫 화면", () => {
  it("참가자만 있으면 /me", () => {
    expect(roleHome(["participant"])).toBe("/me");
    expect(roleHome([])).toBe("/me");
  });
  it("메이트는 /host", () => {
    expect(roleHome(["participant", "host"])).toBe("/host");
  });
  it("관리자는 /admin (여러 역할이면 관리자가 우선)", () => {
    expect(roleHome(["admin"])).toBe("/admin");
    expect(roleHome(["participant", "host", "admin"])).toBe("/admin");
  });
  it("알 수 없는 역할 값은 무시하고 /me", () => {
    expect(roleHome(["superuser", "root"])).toBe("/me");
  });
});
