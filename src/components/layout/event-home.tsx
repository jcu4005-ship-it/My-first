import Image from "next/image";
import Link from "next/link";
import { CalendarCheck, ChevronRight, MessageSquareHeart, ShieldCheck } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { EventSwitch } from "@/components/layout/event-switch";
import { SectionHead } from "@/components/layout/section-head";
import { ServiceGrid } from "@/components/layout/service-grid";
import { Go } from "@/components/ui/go";
import { MateCards } from "@/components/providers/mate-card";
import { RecentViews } from "@/components/products/recent-views";
import { ProductList } from "@/components/products/product-card";
import { ProviderList } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { homeServicePhoto, mood } from "@/config/mood";
import { HALL, homeServices, serviceGroups } from "@/config/wedding";
import { TripRow } from "@/components/layout/trip-row";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { servicesForEvent, type CategoryNode, type CategoryTree } from "@/lib/categories/tree";
import { listMates } from "@/lib/products/mates";
import { addDays, kstToday } from "@/lib/products/schedule";
import { withTrip, type Trip } from "@/lib/trip";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";

/** 예약하기 전에 메이트에게 확인할 것. 시세나 통계처럼 근거가 필요한 내용은 적지 않는다 */
const PREP: Record<string, string[]> = {
  [HALL]: ["보증 인원과 식대, 대관료를 더한 총액", "사진, 꽃, 사회자를 외부에서 데려와도 되는지", "예식 사이 간격과 주차 대수"],
  planner: ["대신 해 주는 일과 직접 해야 하는 일", "제휴 업체 밖에서도 고를 수 있는지"],
  wedding_dress: ["입어 볼 수 있는 벌 수와 추가 비용", "수선 횟수와 반납 날짜"],
  makeup: ["식장으로 출장을 오는지", "혼주와 하객도 함께 받을 수 있는지", "시작 시간과 걸리는 시간"],
  photographer: ["원본과 보정본을 몇 장 받는지", "받기까지 걸리는 기간", "촬영하는 사람이 누구인지"],
  videographer: ["완성본의 길이와 받는 기간", "수정할 수 있는 횟수"],
  emcee: ["예식 전에 만나거나 통화하는지", "대본을 함께 고칠 수 있는지", "2부 진행도 맡는지"],
  singer: ["부를 곡을 정할 수 있는지", "반주와 마이크를 직접 준비하는지"],
  florist: ["계절에 따라 꽃이 바뀌는지", "받는 시간과 장소"],
};
const PROMISES = [[ShieldCheck, "사업자 확인한 메이트만"], [CalendarCheck, "겹치지 않는 예약"], [MessageSquareHeart, "예약한 분만 쓰는 후기"]] as const;

/*
 * 행사 홈 (/events/..). 기준: docs/design/home (2026-12-31 대표 지시).
 * 숫자·후기·메이트 사진은 실제 데이터만. 없으면 구역을 숨긴다. 직군 사진은 분위기 연출용이다.
 * trip: 웨딩 홈에서만 받는 날짜와 지역. 아래의 찾기 링크에 그대로 실린다.
 */
export async function EventHome({ tree, event, trip }: { tree: CategoryTree; event: CategoryNode; trip?: Trip }) {
  const slug = event.slug, at = (path: string) => (trip ? withTrip(path, trip) : path);
  const none = { items: [], hasMore: false };
  const [recent, providersRaw, more, popularRaw, free] = await Promise.all([
    listPublicProducts({ eventType: slug, sort: "recent", page: 1 }).catch(() => none),
    listPublicProviders({ eventType: slug, page: 1 }).catch(() => none),
    listPublicProviders({ eventType: slug, page: 2 }).catch(() => none),
    listPublicProducts({ eventType: slug, sort: "popular", page: 1 }).catch(() => none),
    trip?.day ? listMates({ eventType: slug, day: trip.day, region: trip.region }).catch(() => none) : none,
  ]);
  const all = servicesForEvent(tree, event).map((c) => ({ slug: c.slug, name: c.name, href: at(`/providers?event=${slug}&category=${c.slug}`), photo: homeServicePhoto(c.slug, c.image_path) }));
  const { shown, rest } = homeServices(slug, all);
  const providers = providersRaw.items.slice(0, 8);
  const loved = popularRaw.items.filter((p) => p.booking_count >= 5).slice(0, 6); // 확정 예약 5건 이상인 상품이 3개는 되어야 "예약이 많은"이라고 적는다 (J14)
  const popular = loved.length >= 3 ? loved : [];
  const since = addDays(kstToday(), -30);
  const fresh = [...providersRaw.items, ...more.items].filter((p) => p.joined_at && p.joined_at.slice(0, 10) >= since).sort((a, b) => b.joined_at!.localeCompare(a.joined_at!)).slice(0, 8); // 30일 안에 입점한 메이트가 3곳 이상일 때만
  const guide = shown.flatMap((c) => (PREP[c.slug] ? [{ ...c, asks: PREP[c.slug] }] : []));
  const products = popular.length > 0 ? popular : recent.items.slice(0, 6);
  const q = `event=${slug}`;

  return (
    <Blue className="cust [&_footer]:mt-0">
      <SiteHeader />
      <main className="flex-1 overflow-x-clip">
        <section className="mx-auto w-full max-w-6xl px-5 pb-7" aria-label={`${event.name}에 필요한 직군`}>
          <div className="flex items-center justify-between gap-3 pt-1 pb-[18px]">
            <h1 data-testid="home-title">누구를 찾으세요?</h1>
            <EventSwitch tree={tree} event={event} href={(s) => `/events/${s}`} />
          </div>
          {trip && <TripRow trip={trip} today={kstToday()} last={addDays(kstToday(), 365)} regions={BUSINESS_REGIONS} />}
          <ServiceGrid services={shown} rest={rest} groups={serviceGroups(slug, all)} />
          <Link href={at(`/plan?${q}${trip && !trip.day !== !trip.region ? "&edit=1" : ""}`)} className="budget" data-testid="home-plan-link">
            <Image src={mood("table")} alt="" fill sizes="(min-width: 1024px) 1100px, 100vw" className="object-cover object-[50%_12%]" />
            <span aria-hidden className="photo-veil" />
            <span className="relative"><b>예산에 맞춰 한 번에 찾기</b><span>금액을 정하면 필요한 메이트를 추천합니다</span></span>
            <ChevronRight aria-hidden className="relative size-6 shrink-0" strokeWidth={1.6} />
          </Link>
        </section>

        {trip?.day && free.items.length > 0 && <section className="mx-auto max-w-6xl px-5 pt-9 lg:pt-20" aria-label="고른 날짜에 가능한 메이트" data-testid="home-free">
          <div className="mb-4"><SectionHead title={`${Number(trip.day.slice(5, 7))}월 ${Number(trip.day.slice(8))}일 예약 가능한 메이트`} href={at(`/providers?${q}`)} more="모두 보기" /></div>
          <MateCards mates={free.items.slice(0, 4)} day={trip.day} region={trip.region} />
        </section>}

        <RecentViews />

        {products.length > 0 && (
          <section className="mx-auto max-w-6xl pt-16 lg:pt-28" data-testid={popular.length > 0 ? "home-popular" : "home-featured"} aria-label="행사 상품">
            <div className="mb-4 px-5"><SectionHead title={popular.length > 0 ? "예약이 많은 서비스" : "새로 올라온 서비스"} href={at(popular.length > 0 ? `/products?${q}&sort=popular` : `/products?${q}`)} more="상품 전체 보기" /></div>
            <ProductList products={products} rail />
          </section>
        )}

        {fresh.length >= 3 && <section className="mx-auto max-w-6xl pt-9 lg:pt-20" aria-label="새로 입점한 메이트" data-testid="home-new">
          <div className="mb-4 px-5"><SectionHead title="새로 입점한 메이트" href={at(`/providers?${q}`)} more="메이트 전체 보기" /></div>
          <ProviderList providers={fresh} rail />
        </section>}

        {fresh.length < 3 && providers.length > 0 && !(trip?.day && free.items.length > 0) && <section className="mx-auto max-w-6xl pt-9 lg:pt-20" aria-label="메이트" data-testid="home-providers">
          <div className="mb-4 px-5"><SectionHead title="지금 만날 수 있는 메이트" href={at(`/providers?${q}`)} more="메이트 전체 보기" /></div>
          <ProviderList providers={providers} rail />
        </section>}

        {guide.length > 0 && <section className="mx-auto max-w-6xl px-5 pt-9 lg:pt-20" aria-label="직군별 준비 안내" data-testid="home-guide">
          <h2>예약하기 전에 물어볼 것</h2>
          <ul className="mt-3 border-b border-border lg:grid lg:grid-cols-2 lg:gap-x-10">
            {guide.map((g) => <li key={g.slug} className="border-t border-border"><details><summary className="row py-3 font-semibold!">{g.name}<Go /></summary><div className="pb-4"><ul className="list-disc space-y-1 pl-5 text-[16px] leading-[1.6] break-keep text-muted-foreground">{g.asks.map((x) => <li key={x}>{x}</li>)}</ul><Link href={g.href} className="btn mt-3">{g.name} 보기</Link></div></details></li>)}
          </ul>
        </section>}

        <section className="mx-auto max-w-6xl px-5 pt-9 pb-12 lg:py-20" data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <ul className="grid grid-cols-3 gap-3 text-center text-[16px] leading-[1.4] font-semibold break-keep">
            {PROMISES.map(([Icon, text]) => <li key={text}><Icon aria-hidden className="mx-auto mb-2.5 size-10" strokeWidth={1.1} />{text}</li>)}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-14 lg:pb-24" aria-label="지역별 메이트" data-testid="home-regions">
          <h2>지역으로 찾기</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={withTrip(`/providers?${q}`, { day: trip?.day, region: r })} className="btn px-3.5!">{r}</Link></li>)}
          </ul>
          <Link href="/join" className="btn mt-10 w-full sm:w-auto" data-testid="home-provider-apply">입점 안내 보기</Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
