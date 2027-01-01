import Link from "next/link";

import { HALL } from "@/config/wedding";

type Shared = { event?: string; category?: string; region?: string; day?: string; min?: string; max?: string; sort?: string };

/** 메이트 찾기 ↔ 상품 검색. 두 목록은 섞지 않고, 함께 쓰는 조건만 들고 오간다 */
export function FindSwitch({ now, q }: { now: "mates" | "products"; q: Shared }) {
  // 웨딩홀의 가격 조건은 메이트 목록에서는 예상 총액, 상품 검색에서는 계약금이라 뜻이 달라 넘기지 않는다
  const money = q.category === HALL ? {} : { min: q.min, max: q.max, sort: q.sort?.startsWith("price_") ? q.sort : undefined };
  const shared = new URLSearchParams(Object.entries({ event: q.event, category: q.category, region: q.region, day: q.day, ...money }).filter((e): e is [string, string] => Boolean(e[1]))).toString();
  return (
    <nav aria-label="찾는 대상" className="tabs mb-4" data-testid="find-switch">
      {([["mates", "/providers", "메이트로 보기"], ["products", "/products", "상품으로 보기"]] as const).map(([k, path, label]) => (
        <Link key={k} href={shared ? `${path}?${shared}` : path} aria-current={k === now ? "page" : undefined} className="tab" data-testid={`find-${k}`}>{label}</Link>
      ))}
    </nav>
  );
}
