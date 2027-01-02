import "server-only";

import { getCategoryTree } from "@/lib/categories/queries";
import { eventNamer } from "@/lib/categories/tree";
import type { HallInfo } from "@/lib/products/hall-info";
import { isHall } from "@/lib/products/hall-quote";
import type { HallTerm } from "@/lib/products/hall-terms";
import { publicImageUrl, workFile, workPhotoPath } from "@/lib/storage/images";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** fixed = 정해진 가격 상품, consult = 유료 상담 상품 */
export type PriceType = "fixed" | "consult";

export type PublicProductCard = {
  slug: string;
  title: string;
  summary: string;
  category_slug: string;
  category_name: string;
  event_type_slug: string | null;
  event_type_name: string | null;
  services: { slug: string; name: string }[];
  events: { slug: string; name: string }[];
  regions: string[];
  starting_price: number | null;
  cover_path: string | null;
  provider_slug: string;
  provider_name: string;
  published_at: string | null;
  price_type: PriceType;
  review_count: number;
  rating_avg: number | null;
  booking_count: number;
};

export type PublicProductDetail = {
  slug: string;
  title: string;
  summary: string;
  description: string;
  category_slug: string;
  category_name: string;
  event_type_slug: string | null;
  event_type_name: string | null;
  services: { slug: string; name: string }[];
  events: { slug: string; name: string }[];
  regions: string[];
  starting_price: number | null;
  price_note: string;
  price_type: PriceType;
  service_duration: string;
  inclusions: string[];
  cancellation_policy: string;
  options: { name: string; extra_price: number; description: string }[];
  hall_terms?: HallTerm[];
  hall_info?: HallInfo | null;
  photos: { path: string; alt: string }[];
  provider: { slug: string; name: string; headline: string; verification_level: string };
  published_at: string | null;
};

export const PRODUCTS_PAGE_SIZE = 24;
export type ProductSort = "recent" | "popular" | "rating" | "price_asc" | "price_desc";

/** 고객에게 공개된 상품 목록 (승인 + 활성 + 사업자 확인된 상품만, DB가 걸러서 준다). 다음 쪽이 있는지 알려고 1개 더 받는다 */
export async function listPublicProducts(filter: {
  category?: string;
  eventType?: string;
  region?: string;
  query?: string;
  sort?: ProductSort;
  minPrice?: number;
  maxPrice?: number;
  day?: string;
  minRating?: number;
  page?: number;
  size?: number;
}): Promise<{ items: PublicProductCard[]; hasMore: boolean }> {
  const page = Math.max(1, filter.page ?? 1);
  const size = filter.size ?? PRODUCTS_PAGE_SIZE;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("public_search_products", {
    p_query: filter.query || null,
    p_category: filter.category || null,
    p_event_type: filter.eventType || null,
    p_region: filter.region || null,
    p_sort: filter.sort ?? "recent",
    p_limit: size + 1,
    p_offset: (page - 1) * size,
    p_min_price: filter.minPrice ?? null,
    p_max_price: filter.maxPrice ?? null,
    p_day: filter.day ?? null,
    p_min_rating: filter.minRating ?? null,
  });
  if (error) throw new Error(`상품 목록 조회 실패: ${error.message}`);
  const tree = await getCategoryTree();
  const rows = ((data ?? []) as PublicProductCard[]).map((r) => ({ ...r, category_name: eventNamer(tree, filter.eventType ?? r.event_type_slug)(r.category_name) }));
  return { items: rows.slice(0, size), hasMore: rows.length > size };
}

/** 상품 상세: 공개 조건을 못 맞추면 null (심사 대기·보관·판매 중지·없는 주소 모두 같은 결과) */
export async function getPublicProduct(slug: string): Promise<PublicProductDetail | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("public_get_product", { p_slug: slug });
  const p = (data ?? null) as PublicProductDetail | null;
  if (!p) return null;
  const name = eventNamer(await getCategoryTree(), p.event_type_slug);
  return { ...p, category_name: name(p.category_name), services: p.services.map((s) => ({ ...s, name: name(s.name) })) };
}

/** 이 가운데 웨딩홀 상품. 웨딩홀의 기본 가격은 계약금이라 이름을 달리 적어야 한다 */
export async function getHallSlugs(slugs: string[]): Promise<Set<string>> {
  const all = await Promise.all(slugs.map(getPublicProduct));
  return new Set(all.flatMap((p) => (p && isHall(p) ? [p.slug] : [])));
}

/** 목록 앞에 둘 대표 사진과 직군. 공개가 끝난 상품은 빠지고 화면은 기본 그림을 쓴다 */
export async function getProductThumbs(slugs: string[]): Promise<Map<string, { src: string | null; service: string }>> {
  const all = await Promise.all([...new Set(slugs)].map((s) => getPublicProduct(s).catch(() => null)));
  return new Map(all.flatMap((p) => (p ? [[p.slug, { src: publicImageUrl("product-photos", p.photos[0]?.path), service: p.category_slug }] as const] : [])));
}

/** 고객에게 보이는 열린 날짜 (공개 상품만, 오늘 이후) */
export async function getPublicOpenDays(slug: string): Promise<string[]> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return [];
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("public_product_open_days", { p_slug: slug, p_from: null, p_to: null });
  return ((data ?? []) as { day: string }[]).map((r) => r.day);
}


export type PublicReviews = {
  product: { count: number; avg: number | null };
  provider: { review_count: number; avg: number | null; completed: number };
  items: { rating: number; body: string; author: string; created_at: string; reply: string | null }[];
};

/** 공개 상품의 후기 목록과 사업자 신뢰도 요약 (숨긴 후기 제외) */
export async function getPublicReviews(slug: string): Promise<PublicReviews | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("public_get_product_reviews", { p_slug: slug, p_limit: 20 });
  return (data as PublicReviews | null) ?? null;
}

export type PublicProvider = {
  slug: string;
  name: string;
  headline: string;
  bio: string;
  career: string;
  regions: string[];
  style_tags: string[];
  verification_level: string;
  category_name: string | null;
  services: string[];
  events: string[];
  member_since: string;
  trust: { completed: number; review_count: number; avg: number | null };
  portfolio: { kind: string; url: string; title: string; caption: string }[];
  photos: { path: string; alt: string }[];
  /** 메이트가 올린 영상의 주소 */
  videos: string[];
  products: { slug: string; title: string; summary: string; starting_price: number | null; price_type: PriceType; cover_path: string | null }[];
};
export async function getPublicProvider(slug: string): Promise<PublicProvider | null> {
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(slug)) return null;
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("public_get_provider", { p_slug: slug });
  const p = (data ?? null) as PublicProvider | null;
  if (!p) return null;
  const own = p.portfolio.map((i) => ({ item: i, file: workFile(i.url) })); // 메이트가 올린 작업 사진을 상품 사진보다 먼저
  const name = eventNamer(await getCategoryTree(), null);
  return { ...p, category_name: p.category_name && name(p.category_name), services: p.services.map(name), portfolio: own.filter((o) => !o.file).map((o) => o.item), videos: own.flatMap((o) => (o.file?.video ? [o.file.src] : [])), photos: [...own.flatMap((o) => (o.file && !o.file.video ? [{ path: o.file.path, alt: o.item.title }] : [])), ...p.photos] };
}

export async function isFavorite(slug: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("is_product_favorite", { p_slug: slug });
  return data === true;
}

export type FavoriteProduct = { slug: string; title: string; summary: string; starting_price: number | null; provider_name: string; provider_slug: string; saved_at: string };
export async function getMyFavorites(): Promise<FavoriteProduct[]> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.rpc("my_favorite_products");
  return (data ?? []) as FavoriteProduct[];
}

export type PublicProviderCard = {
  slug: string;
  /** 입점 시각. 20270115000100 이전 DB에서는 없다 */
  joined_at?: string;
  /** 예약할 상품이 있는지. 20270117000100 이전 DB에서는 없다 */
  has_product?: boolean;
  name: string;
  headline: string;
  category_slug: string;
  category_name: string | null;
  regions: string[];
  cover: string | null;
  cover_path: string | null;
  starting_price: number | null;
  review_count: number;
  avg: number | null;
};
const PROVIDERS_PER_PAGE = 24;
/** 입점 확인된 메이트 목록 (분야·지역으로 거름). 한 쪽 24명, 다음 쪽이 있으면 hasMore */
export async function listPublicProviders(filter: { category?: string; eventType?: string; region?: string; page?: number }): Promise<{ items: PublicProviderCard[]; hasMore: boolean }> {
  const supabase = await createSupabaseServerClient();
  const page = Math.max(1, filter.page ?? 1);
  const { data } = await supabase.rpc("public_list_providers", {
    p_category: filter.category ?? null,
    p_region: filter.region ?? null,
    p_limit: PROVIDERS_PER_PAGE + 1,
    p_offset: (page - 1) * PROVIDERS_PER_PAGE,
    p_event_type: filter.eventType ?? null,
  } as never);
  const name = eventNamer(await getCategoryTree(), filter.eventType);
  const all = ((data ?? []) as PublicProviderCard[]).map((c) => ({ ...c, category_name: c.category_name && name(c.category_name), cover: publicImageUrl("product-photos", workPhotoPath(c.cover)) }));
  return { items: all.slice(0, PROVIDERS_PER_PAGE), hasMore: all.length > PROVIDERS_PER_PAGE };
}
