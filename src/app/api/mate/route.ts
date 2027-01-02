import type { NextRequest } from "next/server";

import { HALL } from "@/config/wedding";
import { getPublicProduct, getPublicProvider, getPublicReviews } from "@/lib/products/public-queries";
import type { MateInfo } from "@/lib/products/mate-info";

/** 메이트를 고르는 화면에서 여는 소개·포트폴리오. 메이트 상세 화면과 같은 공개 정보만 돌려준다 (공개 조건은 DB가 거른다) */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("product") ?? "";
  const [product, reviews] = await Promise.all([getPublicProduct(slug), getPublicReviews(slug)]);
  const provider = product && (await getPublicProvider(product.provider.slug));
  if (!product || !provider) return Response.json({ error: "not_found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const info: MateInfo = {
    name: provider.name, category: provider.category_name, headline: provider.headline, bio: provider.bio, career: provider.career, regions: provider.regions, styles: provider.style_tags,
    trust: provider.trust, photos: provider.photos, videos: provider.videos, links: provider.portfolio.map(({ url, title, caption }) => ({ url, title, caption })),
    product: { summary: product.summary, description: product.description, duration: product.service_duration, inclusions: product.inclusions, hallTerms: product.services.some((s) => s.slug === HALL) ? product.hall_terms ?? [] : null, hallInfo: product.hall_info ?? null },
    reviews: (reviews?.items ?? []).slice(0, 3).map(({ rating, body, author }) => ({ rating, body, author })),
  };
  return Response.json(info, { headers: { "Cache-Control": "no-store" } });
}
