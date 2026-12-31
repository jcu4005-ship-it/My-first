import Image from "next/image";
import Link from "next/link";
import { CalendarCheck, ChevronRight, MessageSquareHeart, ShieldCheck } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { EventSwitch } from "@/components/layout/event-switch";
import { SectionHead } from "@/components/layout/section-head";
import { ServiceGrid } from "@/components/layout/service-grid";
import { ProductList } from "@/components/products/product-card";
import { ProviderList } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { homeServicePhoto, mood } from "@/config/mood";
import { homeServices, serviceGroups } from "@/config/wedding";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { servicesForEvent, type CategoryNode, type CategoryTree } from "@/lib/categories/tree";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";

const PROMISES = [[ShieldCheck, "사업자 확인한 메이트만"], [CalendarCheck, "겹치지 않는 예약"], [MessageSquareHeart, "예약한 분만 쓰는 후기"]] as const;

/*
 * 행사 홈 (/events/..). 기준: docs/design/home (2026-12-31 대표 지시).
 * 숫자·후기·메이트 사진은 실제 데이터만. 없으면 구역을 숨긴다. 직군 사진은 분위기 연출용이다.
 */
export async function EventHome({ tree, event }: { tree: CategoryTree; event: CategoryNode }) {
  const slug = event.slug;
  const none = { items: [], hasMore: false };
  const [recent, providersRaw, popularRaw] = await Promise.all([
    listPublicProducts({ eventType: slug, sort: "recent", page: 1 }).catch(() => none),
    listPublicProviders({ eventType: slug, page: 1 }).catch(() => none),
    listPublicProducts({ eventType: slug, sort: "popular", page: 1 }).catch(() => none),
  ]);
  const all = servicesForEvent(tree, event).map((c) => ({ slug: c.slug, name: c.name, href: `/providers?event=${slug}&category=${c.slug}`, photo: homeServicePhoto(c.slug, c.image_path) }));
  const { shown, rest } = homeServices(slug, all);
  const providers = providersRaw.items.slice(0, 8);
  const popular = popularRaw.items.filter((p) => p.booking_count > 0).slice(0, 6); // 실제 확정 예약이 있는 상품만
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
          <ServiceGrid services={shown} rest={rest} groups={serviceGroups(slug, all)} />
          <Link href={`/plan?${q}`} className="budget" data-testid="home-plan-link">
            <Image src={mood("table")} alt="" fill sizes="(min-width: 1024px) 1100px, 100vw" className="object-cover object-[50%_12%]" />
            <span aria-hidden className="photo-veil" />
            <span className="relative"><b>예산에 맞춰 한 번에 찾기</b><span>금액을 정하면 필요한 메이트를 추천합니다</span></span>
            <ChevronRight aria-hidden className="relative size-6 shrink-0" strokeWidth={1.6} />
          </Link>
        </section>

        <section className="mx-auto max-w-6xl pt-9 lg:pt-20" aria-label="메이트" data-testid="home-providers">
          <div className="mb-4 px-5"><SectionHead title="지금 만날 수 있는 메이트" href={`/providers?${q}`} more="메이트 전체 보기" /></div>
          {providers.length > 0 ? <ProviderList providers={providers} rail /> : <p className="px-5 text-[15px] text-muted-foreground">사업자 확인을 마친 메이트를 준비하고 있습니다.</p>}
        </section>

        {products.length > 0 && (
          <section className="mx-auto max-w-6xl pt-16 lg:pt-28" data-testid={popular.length > 0 ? "home-popular" : "home-featured"} aria-label="행사 상품">
            <div className="mb-4 px-5"><SectionHead title={popular.length > 0 ? "예약이 많은 서비스" : "새로 올라온 서비스"} href={popular.length > 0 ? `/products?${q}&sort=popular` : `/products?${q}`} more="상품 전체 보기" /></div>
            <ProductList products={products} rail />
          </section>
        )}

        <div className="relative mt-16 h-[78svh] max-h-[760px] min-h-[420px] overflow-hidden lg:mt-28">
          <Image src={mood("veil")} alt="" fill sizes="100vw" className="object-cover object-[50%_30%]" />
        </div>
        <section className="mx-auto max-w-6xl px-5 pt-9 pb-12 lg:py-20" data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <ul className="grid grid-cols-3 gap-3 text-center text-[16px] leading-[1.4] font-semibold break-keep">
            {PROMISES.map(([Icon, text]) => <li key={text}><Icon aria-hidden className="mx-auto mb-2.5 size-10" strokeWidth={1.1} />{text}</li>)}
          </ul>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-14 lg:pb-24" aria-label="지역별 메이트" data-testid="home-regions">
          <h2>지역으로 찾기</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={`/providers?${q}&region=${encodeURIComponent(r)}`} className="btn px-3.5!">{r}</Link></li>)}
          </ul>
          <Link href="/join" className="btn mt-10 w-full sm:w-auto" data-testid="home-provider-apply">입점 안내 보기</Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
