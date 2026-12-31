import "server-only";

import { HALL } from "@/config/wedding";
import { publicImageUrl } from "@/lib/storage/images";

import { getHallLocations, listPublicProducts, listPublicProviders, type PublicProductCard } from "./public-queries";

export type MateCard = { slug: string; name: string; regions: string[]; title: string; price: number | null; consult: boolean; cover: string | null; product: string | null; place?: string };
export type MateFilter = { category?: string; eventType?: string; region?: string; day?: string; minPrice?: number; maxPrice?: number; sort?: "price_asc" | "price_desc"; page?: number };
const PER_PAGE = 24;
const CHUNK = 49; // DB 함수가 한 번에 주는 최대치(50) 안에서
const MAX_CHUNKS = 10;

async function matchingProducts({ category, eventType, region, day, minPrice, maxPrice, sort }: MateFilter): Promise<PublicProductCard[]> {
  const rows: PublicProductCard[] = [];
  for (let page = 1; page <= MAX_CHUNKS; page++) {
    const { items, hasMore } = await listPublicProducts({ category, eventType, region, day, minPrice, maxPrice, sort, page, size: CHUNK });
    rows.push(...items);
    if (!hasMore) break;
  }
  return rows;
}

/** 카드에 적을 상품: 행사 진행 상품 가운데 가장 싼 것, 없으면 상담 상품 */
function pick(rows: PublicProductCard[]) {
  const cheap = (a: PublicProductCard, b: PublicProductCard) => (a.starting_price ?? Infinity) - (b.starting_price ?? Infinity);
  return [...rows.filter((r) => r.price_type === "fixed").sort(cheap), ...rows.filter((r) => r.price_type !== "fixed").sort(cheap)][0];
}

/** 웨딩홀은 구까지 적는다. product 는 카드에 적은 상품(하트로 저장하는 대상) */
export async function listMates(f: MateFilter): Promise<{ items: MateCard[]; hasMore: boolean }> {
  const r = await mateCards(f);
  if (f.category !== HALL) return r;
  const places = await getHallLocations(r.items.flatMap((m) => (m.product ? [m.product] : [])));
  return { ...r, items: r.items.map((m) => ({ ...m, place: m.product ? places.get(m.product) : undefined })) };
}

/** 메이트 목록 카드. 날짜·가격은 상품에 있는 값이라, 그 조건을 고르면 조건에 맞는 상품이 있는 메이트만 남긴다 */
async function mateCards(f: MateFilter): Promise<{ items: MateCard[]; hasMore: boolean }> {
  const page = Math.max(1, f.page ?? 1);
  const byProduct = Boolean(f.day || f.minPrice !== undefined || f.maxPrice !== undefined || f.sort);
  const [products, mates] = await Promise.all([matchingProducts(f), byProduct ? null : listPublicProviders({ category: f.category, eventType: f.eventType, region: f.region, page })]);
  const mine = new Map<string, PublicProductCard[]>();
  for (const p of products) mine.set(p.provider_slug, [...(mine.get(p.provider_slug) ?? []), p]);
  const best = [...mine].map(([slug, rows]) => [slug, pick(rows)] as const);

  if (mates) {
    const of = new Map(best);
    return {
      hasMore: mates.hasMore,
      items: mates.items.map((m) => {
        const p = of.get(m.slug);
        return { product: p?.slug ?? null, slug: m.slug, name: m.name, regions: m.regions, title: p?.title ?? m.category_name ?? "", price: p?.starting_price ?? null, consult: p?.price_type === "consult", cover: publicImageUrl("product-photos", p?.cover_path ?? m.cover_path) ?? m.cover };
      }),
    };
  }
  if (f.sort) best.sort(([, a], [, b]) => ((a.starting_price ?? 0) - (b.starting_price ?? 0)) * (f.sort === "price_desc" ? -1 : 1));
  const from = (page - 1) * PER_PAGE;
  return {
    hasMore: best.length > from + PER_PAGE,
    items: best.slice(from, from + PER_PAGE).map(([slug, p]) => ({ product: p.slug, slug, name: p.provider_name, regions: p.regions, title: p.title, price: p.starting_price, consult: p.price_type === "consult", cover: publicImageUrl("product-photos", p.cover_path) })),
  };
}
