import { describe, expect, it } from "vitest";

import { isValidBusinessNumber, maskBusinessNumber, normalizeBusinessNumber, startsWithRegion } from "@/lib/business/business-number";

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

  it("모두 0인 번호는 거부한다", () => {
    expect(isValidBusinessNumber("000-00-00000")).toBe(false);
  });

  it("주소는 시·도부터 시작해야 한다", () => {
    for (const x of ["서울 강남구 1", "충북 청주시", "충청남도 천안시", "전북특별자치도 전주시", "경상남도 창원시", "경기도 광주시"]) expect(startsWithRegion(x)).toBe(true);
    for (const x of ["강남구 1", "충주시", "경주시", ""]) expect(startsWithRegion(x)).toBe(false);
  });

  it("앞 3자리만 보이게 가린다", () => {
    expect(maskBusinessNumber("100-00-00009")).toBe("100-**-*****");
    expect(maskBusinessNumber("")).toBe("");
  });
});
