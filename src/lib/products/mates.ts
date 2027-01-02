import "server-only";

import { HALL } from "@/config/wedding";
import { publicImageUrl } from "@/lib/storage/images";

import { canHost, hallLine, listQuote } from "./hall-quote";
import { getPublicProduct, listPublicProducts, listPublicProviders, type PublicProductCard } from "./public-queries";

export type MateCard = { slug: string; name: string; regions: string[]; title: string; /** 사진이 없을 때 보일 직군 그림 */ service: string; price: number | null; consult: boolean; cover: string | null; product: string | null; /** 메이트나 상품의 한 줄 소개 */ line: string; /** 웨딩홀: 위치와 좌석, 예상 총액 */ hall?: { line: string; price: string } };
export type MateFilter = { category?: string; eventType?: string; region?: string; day?: string; minPrice?: number; maxPrice?: number; sort?: "price_asc" | "price_desc"; /** 웨딩홀만 */ guests?: number; page?: number };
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

/** 사진이 있는 메이트를 먼저 보여 준다 (그 안의 순서는 그대로) */
const photosFirst = <T,>(rows: T[], cover: (row: T) => unknown) => [...rows.filter(cover), ...rows.filter((r) => !cover(r))];

export async function listMates(f: MateFilter): Promise<{ items: MateCard[]; hasMore: boolean }> {
  const r = await (f.category === HALL ? hallCards(f) : mateCards(f));
  return { ...r, items: photosFirst(photosFirst(r.items, (m) => m.cover), (m) => m.product) }; // 예약할 상품이 있는 메이트가 먼저 (D-083)
}

/**
 * 웨딩홀 목록. 카드에 예상 총액을 적으므로 가격 조건과 순서도 계약금(기본 가격)이 아니라 예상 총액으로 맞춘다.
 * 상품을 하나씩 읽는다. 웨딩홀이 수백 곳으로 늘면 DB에서 한 번에 받는 목록으로 바꾼다.
 */
async function hallCards(f: MateFilter): Promise<{ items: MateCard[]; hasMore: boolean }> {
  const page = Math.max(1, f.page ?? 1);
  const narrowed = Boolean(f.day || f.minPrice !== undefined || f.maxPrice !== undefined || f.sort || f.guests);
  const [products, mates] = await Promise.all([
    matchingProducts({ category: f.category, eventType: f.eventType, region: f.region, day: f.day }),
    narrowed ? null : listPublicProviders({ category: f.category, eventType: f.eventType, region: f.region, page }),
  ]);
  const onPage = mates && new Set(mates.items.map((m) => m.slug));
  const rows = await Promise.all(products.filter((p) => !onPage || onPage.has(p.provider_slug)).map(async (p) => {
    const info = (await getPublicProduct(p.slug))?.hall_info ?? null;
    return { p, info, quote: listQuote(info, f.guests) };
  }));
  const fits = rows.filter(({ info, quote: { total } }) => (!f.guests || canHost(info, f.guests))
    && (f.minPrice === undefined || (total !== null && total >= f.minPrice)) && (f.maxPrice === undefined || (total !== null && total <= f.maxPrice)));
  fits.sort((a, b) => (a.quote.total ?? Infinity) - (b.quote.total ?? Infinity) || 0); // 한 메이트의 상품이 여럿이면 총액이 낮은 것을 카드에 적는다
  const best = new Map<string, (typeof fits)[number]>();
  for (const r of fits) if (!best.has(r.p.provider_slug)) best.set(r.p.provider_slug, r);
  const card = ({ p, info, quote }: (typeof fits)[number]): MateCard => ({
    product: p.slug, slug: p.provider_slug, name: p.provider_name, regions: p.regions, title: p.title, service: HALL, line: p.summary, price: p.starting_price, consult: p.price_type === "consult",
    cover: publicImageUrl("product-photos", p.cover_path), hall: { line: hallLine(info, false), price: quote.text },
  });
  if (mates) {
    return {
      hasMore: mates.hasMore,
      items: mates.items.map((m) => {
        const r = best.get(m.slug);
        const cover = publicImageUrl("product-photos", m.cover_path) ?? m.cover;
        return r ? { ...card(r), name: m.name, cover: card(r).cover ?? cover } : { product: null, slug: m.slug, name: m.name, regions: m.regions, title: m.category_name ?? "", service: HALL, line: m.headline, price: null, consult: false, cover, hall: { line: "", price: listQuote(null).text } };
      }),
    };
  }
  // 총액을 모르는 곳은 가격 순서에서 늘 뒤에 둔다. 순서를 고르지 않았으면 최근 상품 순서 그대로
  const order = new Map(products.map((p, i) => [p.slug, i]));
  const list = [...best.values()].sort((a, b) => {
    if (!f.sort) return order.get(a.p.slug)! - order.get(b.p.slug)!;
    if (a.quote.total === null || b.quote.total === null) return Number(a.quote.total === null) - Number(b.quote.total === null);
    return (a.quote.total - b.quote.total) * (f.sort === "price_desc" ? -1 : 1);
  });
  const from = (page - 1) * PER_PAGE;
  return { hasMore: list.length > from + PER_PAGE, items: photosFirst(list.map(card), (m) => m.cover).slice(from, from + PER_PAGE) };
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
        return { product: p?.slug ?? null, slug: m.slug, name: m.name, regions: m.regions, title: p?.title ?? m.category_name ?? "", service: f.category ?? m.category_slug, line: m.headline || p?.summary || "", price: p?.starting_price ?? null, consult: p?.price_type === "consult", cover: publicImageUrl("product-photos", p?.cover_path ?? m.cover_path) ?? m.cover };
      }),
    };
  }
  if (f.sort) best.sort(([, a], [, b]) => ((a.starting_price ?? 0) - (b.starting_price ?? 0)) * (f.sort === "price_desc" ? -1 : 1));
  const from = (page - 1) * PER_PAGE;
  return {
    hasMore: best.length > from + PER_PAGE,
    items: photosFirst(best, ([, p]) => p.cover_path).slice(from, from + PER_PAGE).map(([slug, p]) => ({ product: p.slug, slug, name: p.provider_name, regions: p.regions, title: p.title, service: f.category ?? p.category_slug, line: p.summary, price: p.starting_price, consult: p.price_type === "consult", cover: publicImageUrl("product-photos", p.cover_path) })),
  };
}
