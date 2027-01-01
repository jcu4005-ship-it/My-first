import { describe, expect, it } from "vitest";

import { readSearch } from "@/lib/products/search-words";

const services = [
  ["wedding_hall", "웨딩홀"], ["planner", "웨딩 플래너"], ["makeup", "헤어·메이크업"], ["photographer", "사진작가"], ["videographer", "영상작가"],
  ["emcee", "사회자"], ["singer", "축가·연주"], ["florist", "부케·꽃"], ["catering", "피로연·출장 뷔페"],
].map(([slug, name]) => ({ slug: slug!, name: name! }));
const read = (q: string) => readSearch(q, services);

describe("검색어를 직군·지역으로 읽기 (F1)", () => {
  it.each([
    ["사회자", "emcee"], ["MC", "emcee"], ["아나운서", "emcee"], ["스냅", "photographer"], ["본식", "photographer"], ["본식 스냅", "photographer"],
    ["본식 영상", "videographer"], ["축가가수", "singer"], ["싱어", "singer"], ["메이크업", "makeup"], ["웨딩 홀", "wedding_hall"], ["출장 뷔페", "catering"], ["웨딩 플래너 추천", "planner"],
  ])("%s → %s", (q, slug) => expect(read(q)).toEqual({ category: slug, region: undefined, rest: "" }));

  it("지역이 함께 있으면 지역도 읽는다", () => {
    for (const q of ["서울 축가", "축가 서울", "서울축가", "서울시 축가"]) expect(read(q)).toEqual({ category: "singer", region: "서울", rest: "" });
    expect(read("부산")).toEqual({ category: undefined, region: "부산", rest: "" });
  });

  it("모르는 말은 남기고, 이름 안에 든 직군 말은 직군으로 보지 않는다", () => {
    expect(read("없는말")).toEqual({ category: undefined, region: undefined, rest: "없는말" });
    expect(read("김하늘 사회자")).toEqual({ category: "emcee", region: undefined, rest: "김하늘" });
    expect(read("사회자연")).toEqual({ category: undefined, region: undefined, rest: "사회자연" });
  });

  it("지금 열려 있지 않은 직군으로는 보내지 않는다", () => {
    expect(readSearch("반지", services).category).toBeUndefined();
    expect(readSearch("본식", services.filter((s) => s.slug !== "photographer")).category).toBeUndefined();
  });
});
