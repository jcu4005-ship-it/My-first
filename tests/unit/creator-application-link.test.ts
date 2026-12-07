import { describe, expect, it } from "vitest";

import { normalizeSnsLink } from "@/lib/validation/creator-application";

describe("메이트 지원 SNS 칸", () => {
  it("빈칸은 그대로", () => expect(normalizeSnsLink("  ")).toBe(""));
  it("https 주소는 그대로", () => expect(normalizeSnsLink("https://instagram.com/a.b")).toBe("https://instagram.com/a.b"));
  it("http는 https로", () => expect(normalizeSnsLink("http://blog.me/x")).toBe("https://blog.me/x"));
  it("@아이디는 인스타그램 주소로", () => expect(normalizeSnsLink("@roundi.kr")).toBe("https://instagram.com/roundi.kr"));
  it("주소는 https를 붙여 줌", () => expect(normalizeSnsLink("blog.naver.com/abc")).toBe("https://blog.naver.com/abc"));
});
