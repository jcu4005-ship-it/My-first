import { describe, expect, it } from "vitest";

import { normalizePrice, normalizeRegion, productDraftSchema, productSubmitSchema, readOptions, readPhotos, splitList } from "@/lib/validation/product";

const full = {
  title: "따뜻한 웨딩 사회",
  summary: "하객 눈높이에 맞춘 진행",
  description: "결혼식 사회 8년 경력의 사회자가 식 전체 흐름을 책임집니다.",
  events: "wedding,birthday", services: "emcee",
  regions: "서울, 경기\n서울",
  startingPrice: "300,000원",
  priceNote: "",
  inclusions: "사전 미팅 1회\n큐시트 작성\n",
  cancellationPolicy: "행사 7일 전까지 무료 취소",
};

describe("상품 입력 검증", () => {
  it("금액은 숫자만 남긴다", () => {
    expect(normalizePrice("300,000원")).toBe("300000");
    expect(normalizePrice("")).toBe("");
  });

  it("목록은 빈 줄·중복을 없앤다", () => {
    expect(splitList("서울, 경기,, 서울", /[,\n]/)).toEqual(["서울", "경기"]);
  });

  it("임시 저장은 빈 칸을 허용한다", () => {
    const r = productDraftSchema.safeParse({ title: "", summary: "", description: "", events: "", services: "", regions: "", startingPrice: "", priceNote: "", inclusions: "", cancellationPolicy: "" });
    expect(r.success).toBe(true);
  });

  it("심사 요청은 필수 항목이 모두 있어야 한다", () => {
    const ok = productSubmitSchema.safeParse(full);
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.regions).toEqual(["서울", "경기"]);
      expect(ok.data.startingPrice).toBe("300000");
      expect(ok.data.inclusions).toEqual(["사전 미팅 1회", "큐시트 작성"]);
    }
    for (const [key, value] of Object.entries({ title: "가", summary: "짧음", description: "너무 짧아요", events: "", regions: "", startingPrice: "", cancellationPolicy: "짧음" })) {
      const r = productSubmitSchema.safeParse({ ...full, [key]: value });
      expect(r.success, key).toBe(false);
      if (!r.success) expect(r.error.issues.some((i) => i.path[0] === key), key).toBe(true);
    }
  });

  it("한도를 넘으면 거부한다", () => {
    expect(productDraftSchema.safeParse({ ...full, title: "가".repeat(61) }).success).toBe(false);
    expect(productDraftSchema.safeParse({ ...full, startingPrice: "999999999999" }).success).toBe(false);
    expect(productDraftSchema.safeParse({ ...full, regions: Array.from({ length: 11 }, (_, i) => `지역${i}`).join(",") }).success).toBe(false);
    expect(productDraftSchema.safeParse({ ...full, inclusions: Array.from({ length: 21 }, (_, i) => `항목${i}`).join("\n") }).success).toBe(false);
  });

  it("옵션 행을 읽고 이름 없는 행은 버린다", () => {
    const data: Record<string, string> = { optionName_0: "리허설 추가", optionPrice_0: "50,000", optionName_1: "", optionName_2: "영어 진행", optionPrice_2: "", optionDescription_2: "통역 없이 영어로" };
    const { options, errors } = readOptions((k) => data[k] ?? "");
    expect(options).toEqual([
      { name: "리허설 추가", extraPrice: "50000", description: "" },
      { name: "영어 진행", extraPrice: "0", description: "통역 없이 영어로" },
    ]);
    expect(errors).toEqual({});
  });

  it("이름 없이 금액만 있는 옵션은 오류다", () => {
    const { errors } = readOptions((k) => ({ optionPrice_3: "1000" })[k] ?? "");
    expect(errors.optionName_3).toBeDefined();
  });

  it("사진 행을 읽고 빈 경로는 버린다", () => {
    const data: Record<string, string> = { photoPath_0: "u/a.jpg", photoAlt_0: "진행 모습", photoPath_1: "", photoPath_2: "u/b.jpg" };
    expect(readPhotos((k) => data[k] ?? "")).toEqual([{ path: "u/a.jpg", alt: "진행 모습" }, { path: "u/b.jpg", alt: "" }]);
  });
});

describe("활동 지역 표준화", () => {
  it.each([
    ["서울특별시", "서울"],
    ["경기도", "경기"],
    ["충청북도", "충북"],
    ["제주특별자치도", "제주"],
    ["서울", "서울"],
    ["수원", "수원"],
    ["전국", "전국"],
  ])("%s → %s", (input, expected) => {
    expect(normalizeRegion(input)).toBe(expected);
  });
});
