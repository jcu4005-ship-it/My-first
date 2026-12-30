import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { EventSwitch } from "@/components/layout/event-switch";
import { SectionHead } from "@/components/layout/section-head";
import { ServiceScenes } from "@/components/layout/service-scenes";
import { ProductList } from "@/components/products/product-card";
import { ProviderList } from "@/components/providers/provider-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { mood, sceneOf } from "@/config/mood";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { getCategoryTree } from "@/lib/categories/queries";
import { EMPTY_TREE, openEvents, servicesForEvent } from "@/lib/categories/tree";
import { listPublicProducts, listPublicProviders } from "@/lib/products/public-queries";

/*
 * 행사 홈: 첫 화면(/)에서 고른 행사 하나만 다룬다. 그 행사에 필요한 직군·메이트·상품만 보여 준다.
 * 숫자·후기·메이트 사진은 실제 데이터만. 없으면 구역을 숨긴다. /images/mood 는 분위기 연출용이다.
 */
export const instant = false;

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const event = openEvents(await getCategoryTree().catch(() => EMPTY_TREE)).find((e) => e.slug === slug);
  return event ? { title: event.name, description: `${event.name}에 필요한 메이트를 한곳에서 찾아보세요.` } : { title: "준비 중인 행사", robots: { index: false } };
}

export default async function EventHome({ params }: PageProps<"/events/[slug]">) {
  const { slug } = await params;
  const tree = await getCategoryTree();
  const event = openEvents(tree).find((e) => e.slug === slug);
  if (!event) redirect("/"); // 준비 중이거나 없는 행사는 행사 고르기로
  const none = { items: [], hasMore: false };
  const [recent, providersRaw, popularRaw] = await Promise.all([
    listPublicProducts({ eventType: slug, sort: "recent", page: 1 }).catch(() => none),
    listPublicProviders({ eventType: slug, page: 1 }).catch(() => none),
    listPublicProducts({ eventType: slug, sort: "popular", page: 1 }).catch(() => none),
  ]);
  const services = servicesForEvent(tree, event);
  const providers = providersRaw.items.slice(0, 8);
  const popular = popularRaw.items.filter((p) => p.booking_count > 0).slice(0, 6); // 실제 확정 예약이 있는 상품만
  const products = popular.length > 0 ? popular : recent.items.slice(0, 6);
  const q = `event=${slug}`;

  const line = "flex min-h-[60px] items-center justify-between gap-4 text-[17px]";
  return (
    <Blue className="look relative [&_footer]:mt-0">
      <SiteHeader overlay />
      <main className="flex-1 overflow-x-clip">
        <ServiceScenes
          eventName={event.name}
          first={{ src: mood("banquet"), at: "50% 38%" }}
          services={services.map((c) => ({ slug: c.slug, name: c.name, href: `/providers?${q}&category=${c.slug}`, scene: sceneOf(c.slug, c.image_path) }))}
          title={
            <>
              <EventSwitch name={event.name} />
              <h1 className="text-[28px]! leading-[1.5]! lg:text-[42px]!" data-testid="home-tagline">내 행사에 맞는 메이트,<br />직접 골라 구성하세요</h1>
            </>
          }
        />

        <div className="mx-auto max-w-6xl px-6">
          <Link href={`/plan?${q}`} className={`${line} w5 border-y border-border`} data-testid="home-plan-link">예산으로 구성하기<ArrowRight aria-hidden className="size-5" strokeWidth={1.4} /></Link>
        </div>

        <section className="mx-auto max-w-6xl pt-16 lg:pt-28" aria-label="메이트" data-testid="home-providers">
          <div className="mb-4 px-6"><SectionHead title="지금 만날 수 있는 메이트" href={`/providers?${q}`} srMore="메이트 더보기" /></div>
          {providers.length > 0 ? <ProviderList providers={providers} rail /> : <p className="px-6 text-[15px] text-muted-foreground">사업자 확인을 마친 메이트를 준비하고 있습니다.</p>}
        </section>

        {products.length > 0 && (
          <section className="mx-auto max-w-6xl pt-16 lg:pt-28" data-testid={popular.length > 0 ? "home-popular" : "home-featured"} aria-label="행사 상품">
            <div className="mb-4 px-6"><SectionHead title={popular.length > 0 ? "예약이 많은 서비스" : "새로 올라온 서비스"} href={popular.length > 0 ? `/products?${q}&sort=popular` : `/products?${q}`} srMore="행사 상품 더보기" /></div>
            <ProductList products={products} rail />
          </section>
        )}
        <Link href={`/products?${q}`} className="sr-only" data-testid="home-products-link">행사 상품 보기</Link>

        <div className="relative mt-16 h-[78svh] max-h-[760px] min-h-[420px] overflow-hidden lg:mt-28">
          <Image src={mood("veil")} alt="" fill sizes="100vw" className="object-cover object-[50%_30%]" />
        </div>
        <section className="mx-auto max-w-6xl px-6 pt-10 pb-14 lg:py-20" data-testid="home-promises" aria-label="라운디가 약속하는 것">
          <p className="serif max-w-2xl text-[20px] leading-[1.85] break-keep lg:text-[28px]">사업자 확인을 마친 메이트만 소개합니다. 열려 있는 날짜만 보여 드려 예약이 겹치지 않고, 후기는 실제로 예약한 분만 남깁니다.</p>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-14 lg:pb-24" aria-label="지역별 메이트" data-testid="home-regions">
          <h2>지역으로 찾기</h2>
          <ul className="mt-3 flex flex-wrap gap-x-6">
            {BUSINESS_REGIONS.map((r) => <li key={r}><Link href={`/providers?${q}&region=${encodeURIComponent(r)}`} className="inline-flex min-h-11 min-w-11 items-center text-[16px] text-muted-foreground transition-colors duration-500 hover:text-foreground">{r}</Link></li>)}
          </ul>
          <Link href="/provider/apply" className={`${line} mt-10 border-y border-border`} data-testid="home-provider-apply">메이트 입점 신청<ArrowRight aria-hidden className="size-5" strokeWidth={1.4} /></Link>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
