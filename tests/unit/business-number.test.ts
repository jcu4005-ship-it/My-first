import { describe, expect, it } from "vitest";

import { isValidBusinessNumber, maskBusinessNumber, normalizeBusinessNumber } from "@/lib/business/business-number";

describe("사업자등록번호", () => {
  it("하이픈·공백을 없애 숫자만 남긴다", () => {
    expect(normalizeBusinessNumber("100-00-00009")).toBe("1000000009");
    expect(normalizeBusinessNumber(" 100 00 00009 ")).toBe("1000000009");
  });

  it("체크섬이 맞는 번호만 통과한다", () => {
    expect(isValidBusinessNumber("1000000009")).toBe(true);
    expect(isValidBusinessNumber("100-00-00014")).toBe(true);
    expect(isValidBusinessNumber("124-81-00998")).toBe(true);
    expect(isValidBusinessNumber("1000000010")).toBe(false);
  });

  it("자릿수가 틀리거나 비어 있으면 거부한다", () => {
    expect(isValidBusinessNumber("")).toBe(false);
    expect(isValidBusinessNumber("12345")).toBe(false);
    expect(isValidBusinessNumber("10000000090")).toBe(false);
  });

  it("앞 3자리만 보이게 가린다", () => {
    expect(maskBusinessNumber("100-00-00009")).toBe("100-**-*****");
    expect(maskBusinessNumber("")).toBe("");
  });
});
