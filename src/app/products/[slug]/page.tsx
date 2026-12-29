import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { getCurrentMember } from "@/lib/auth/session";
import { formatPrice } from "@/lib/format";
import { getPublicOpenDays, getPublicProduct, getPublicReviews, isFavorite } from "@/lib/products/public-queries";
import { groupByMonth } from "@/lib/products/schedule";
import { publicImageUrl } from "@/lib/storage/images";

import { FavoriteButton } from "./favorite-button";
import { LoginToReserve, ReservationForm } from "./reservation-form";

export const instant = false;

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) return { title: "상품을 찾을 수 없어요", robots: { index: false } };
  return { title: p.title, description: p.summary, robots: { index: false } };
}

export default async function ProductDetailPage({ params }: PageProps<"/products/[slug]">) {
  const { slug } = await params;
  const p = await getPublicProduct(slug);
  if (!p) notFound();
  const [openDays, member, reviews] = await Promise.all([getPublicOpenDays(slug), getCurrentMember(), getPublicReviews(slug)]);
  const saved = member && member.status === "active" ? await isFavorite(slug) : false;
  const photos = p.photos.map((f) => ({ url: publicImageUrl("product-photos", f.path), alt: f.alt }));

  return (
    <>
      <SiteHeader tabBar={false} />
      <main className="flex-1" data-testid="product-detail">
        <section data-dark className="relative isolate overflow-hidden bg-[#3a2a22] px-4 pt-10 pb-12 text-white sm:px-6 sm:pt-16 sm:pb-20">
          {photos.length > 0 ? (
            <Photo src={photos[0].url} alt="" priority sizes="100vw" fallback={null} className="absolute inset-0 -z-10 size-full object-cover" />
          ) : (
            <Scene seed={slug} className="-z-10 sc-hall" figure={false} />
          )}
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/35 to-black/25" />
          <div className="mx-auto w-full max-w-6xl">
            <Link href="/products" className="block text-sm text-white/85 hover:underline">← 행사 상품</Link>
            <p className="mt-6 inline-flex rounded-full bg-white/15 px-3 py-1 text-sm text-white backdrop-blur">{p.category_name}{p.event_type_name ? ` · ${p.event_type_name}` : ""}</p>
            <h1 className="mt-3 max-w-3xl font-display text-[34px] leading-[1.25] font-light tracking-[-0.03em] break-keep sm:text-[56px]" data-testid="product-title">{p.title}</h1>
            <p className="mt-4 max-w-2xl text-[16px] leading-relaxed text-white/90">{p.summary}</p>
            <p className="mt-5 flex flex-wrap items-center gap-3 text-[15px]" data-testid="product-provider">
              <Link href={`/providers/${p.provider.slug}`} className="font-semibold text-white underline-offset-4 hover:underline" data-testid="provider-profile-link">{p.provider.name}</Link>
              <span className="rounded-full bg-white/15 px-3 py-0.5 text-xs text-white backdrop-blur" data-testid="product-verified">사업자 확인 완료</span>
            </p>
          </div>
        </section>

        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-14">
          <div className="min-w-0">
            {photos.length > 0 && (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="product-photos">
                {photos.map((f, i) => (
                  <li key={i} className={`relative overflow-hidden rounded-[18px] bg-navy shadow-[0_14px_30px_-12px_rgba(30,20,10,.4)] ${i === 0 ? "col-span-2 aspect-[16/9] sm:col-span-3" : "aspect-[4/3]"}`}>
                    <Photo src={f.url} alt={f.alt || `${p.title} 사진 ${i + 1}`} priority={i === 0} sizes={i === 0 ? "(min-width: 1024px) 700px, 100vw" : "(min-width: 640px) 230px, 50vw"} fallback={null} />
                  </li>
                ))}
              </ul>
            )}

        {p.options.length > 0 && (
                  <section className="mt-10" data-testid="product-options">
                <h2 className="font-display text-[26px] font-light">옵션</h2>
                <ul className="mt-3 flex flex-col divide-y border">
                  {p.options.map((o, i) => (
                    <li key={i} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                      <span><span className="font-semibold">{o.name}</span>{o.description && <span className="mt-0.5 block text-muted-foreground">{o.description}</span>}</span>
                      <span className="shrink-0">{o.extra_price > 0 ? `+${formatPrice(o.extra_price)}` : "추가 금액 없음"}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {p.inclusions.length > 0 && (
              <section className="mt-10" data-testid="product-inclusions">
                <h2 className="font-display text-[26px] font-light">포함 내용</h2>
                <ul className="mt-3 list-disc pl-5 text-sm leading-relaxed">{p.inclusions.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </section>
            )}

            <section className="mt-10">
              <h2 className="font-display text-[26px] font-light">상품 소개</h2>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{p.description}</p>
              {p.regions.length > 0 && <p className="mt-4 text-sm text-muted-foreground">활동 지역: {p.regions.join(", ")}</p>}
            </section>

            <section className="mt-10" data-testid="product-reviews">
              <h2 className="font-display text-[26px] font-light">후기{reviews && reviews.product.count > 0 ? ` ${reviews.product.count}개 · 평균 ${reviews.product.avg}점` : ""}</h2>
              {!reviews || reviews.items.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">아직 후기가 없어요. 행사가 끝난 뒤 예약한 고객만 후기를 남길 수 있어요.</p>
              ) : (
                <ul className="mt-3 flex flex-col gap-3">
                  {reviews.items.map((r, i) => (
                    <li key={i} className="border p-4 text-sm" data-testid="product-review">
                      <p className="font-semibold">{r.rating}점 <span className="ml-2 font-normal text-muted-foreground">{r.author}</span></p>
                      <p className="mt-2 whitespace-pre-line leading-relaxed">{r.body}</p>
                      {r.reply && <p className="mt-3 border-l-2 pl-3 text-muted-foreground" data-testid="product-review-reply">사업자 답글: {r.reply}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-10" data-testid="product-cancellation">
              <h2 className="font-display text-[26px] font-light">취소·변경 정책</h2>
              <p className="mt-3 text-sm leading-relaxed whitespace-pre-line">{p.cancellation_policy}</p>
              <p className="mt-2 text-xs text-muted-foreground">사업자가 직접 적은 안내예요.</p>
            </section>

            <section className="mt-8 border p-5" data-testid="product-provider-card">
              <p className="font-semibold"><Link href={`/providers/${p.provider.slug}`} className="underline-offset-4 hover:underline">{p.provider.name}</Link> <span className="text-xs font-normal text-muted-foreground">프로필 보기</span></p>
              {p.provider.headline && <p className="mt-1 text-sm text-muted-foreground">{p.provider.headline}</p>}
              {reviews && (reviews.provider.completed > 0 || reviews.provider.review_count > 0) && (
                <p className="mt-2 text-sm" data-testid="provider-trust">
                  진행한 예약 {reviews.provider.completed}건{reviews.provider.avg != null ? ` · 후기 평균 ${reviews.provider.avg}점 (${reviews.provider.review_count}개)` : ""}
                </p>
              )}
              <p className="mt-3 text-xs text-muted-foreground">운영팀이 사업자등록 정보를 확인한 전문가예요.</p>
            </section>
          </div>

          <aside className="order-first lg:order-none lg:sticky lg:top-24 lg:self-start" aria-label="예약">
            <div className="flex flex-col gap-5">
              <section className="border p-5" data-testid="product-price">
                      <p className="text-sm text-muted-foreground">시작가</p>
                      <p className="mt-1 text-[28px] font-bold">{p.starting_price != null ? formatPrice(p.starting_price) : "-"}<span className="ml-1 text-sm font-normal text-muted-foreground">부터</span></p>
                {p.price_note && <p className="mt-2 text-sm">{p.price_note}</p>}
                      <p className="mt-2 text-xs text-muted-foreground">실제 금액은 행사 조건에 따라 상담으로 정해져요. 예약 요청은 아래에서 날짜를 골라 보낼 수 있어요.</p>
                    </section>


              <section id="reservation" className="scroll-mt-24 rounded-[18px] border p-5" data-testid="product-open-days">
                      <h2 className="font-display text-[22px] font-light">예약 가능한 날짜</h2>
                {openDays.length === 0 ? (
                        <p className="mt-3 text-sm text-muted-foreground">아직 사업자가 정한 날짜가 없어요. 날짜는 상담으로 맞춰요.</p>
                ) : member && member.status === "active" ? (
                        <ReservationForm slug={slug} days={openDays} options={p.options.map((o) => ({ name: o.name, extra_price: o.extra_price }))} />
                ) : (
                        <>
                          <div className="mt-3 flex flex-col gap-3 text-sm">
                      {groupByMonth(openDays).map((g) => (
                              <div key={g.month}>
                                <p className="font-semibold">{Number(g.month.slice(0, 4))}년 {Number(g.month.slice(5))}월</p>
                                <p className="mt-1 leading-relaxed text-muted-foreground">{g.days.map((d) => `${Number(d.slice(8))}일`).join(" · ")}</p>
                              </div>
                      ))}
                          </div>
                          <LoginToReserve next={`/products/${slug}`} />
                        </>
                )}
                    </section>

              {member && member.status === "active" && <FavoriteButton slug={slug} saved={saved} />}
            </div>
          </aside>
        </div>
      </main>
      {/* 휴대폰: 가격과 예약 요청 버튼을 화면 아래에 고정 */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-12px_rgba(30,20,10,.25)] backdrop-blur lg:hidden" data-testid="product-sticky-cta">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
          <p className="min-w-0 text-sm">
            <span className="block text-xs text-muted-foreground">시작가</span>
            <span className="block truncate text-lg font-bold">{p.starting_price != null ? formatPrice(p.starting_price) : "상담 후 결정"}</span>
          </p>
          <a href="#reservation" className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[#2b1f1a] px-6 text-[15px] font-semibold text-white">날짜 고르고 요청하기</a>
        </div>
      </div>
      <div aria-hidden className="h-20 lg:hidden" />
      <SiteFooter />
    </>
  );
}
