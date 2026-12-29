import Link from "next/link";
import { ArrowRight, BookOpen, CalendarCheck, Check, Heart, Layers, Search, ShieldCheck, Store, Users } from "lucide-react";

import { HostCard } from "@/components/hosts/host-card";
import { ContentCard } from "@/components/contents/content-card";
import { Blue } from "@/components/layout/blue";
import { seatsLeft } from "@/components/meetups/badges";
import { CompactGrid } from "@/components/meetups/circle-card";
import { collectDrops, DropList } from "@/components/meetups/drop-list";
import { SiteFooter } from "@/components/site-footer";
import { HomeStage } from "@/components/home/home-stage";
import { SiteHeader } from "@/components/site-header";
import { PILLARS } from "@/config/pillars";
import { getCurrentMember } from "@/lib/auth/session";
import { listPublishedContents } from "@/lib/contents/queries";
import { creatorPhoto } from "@/lib/hosting/avatar";
import { listMyFollowedHosts } from "@/lib/hosting/follows";
import { isNotYetOpen } from "@/lib/meetups/drops";
import { listMyOpenAlerts } from "@/lib/meetups/open-alerts";
import { getProviderCategories } from "@/lib/providers/queries";
import { listPublicProducts } from "@/lib/products/public-queries";
import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { Scene } from "@/components/media/scene";
import { ProductCard } from "@/components/products/product-card";
import { listFeaturedHosts, listUpcomingMeetups, type MeetupCardData } from "@/lib/meetups/queries";

/*
 * 홈 (사업 방향 전환 3단계, 2026-12): 기능 목록이 아니라 사람과 이야기가 먼저 보이는 모바일 매거진 구성.
 * 순서: 대표 문구 → 지금 열리는 프로그램(사진) → 두 갈래 입구 → 메이트 → 프로그램(3분류) → 준비 중 → 저널 → 창립 메이트 모집 → 공간(준비 중)
 * 숫자·후기·사진은 실제 데이터만. 없으면 없다고 보여 주고 채우지 않는다. 결제·수수료·정산 문구는 두지 않는다.
 * 시안: "홈 재설계 시안" (2026-12). 예전 잡지형 소개는 /about.
 */
export const instant = false;

// 지금 신청할 수 있는 프로그램: 모집 중 + 자리 있음 + 열림 시각이 지났거나 없음
const open = (m: MeetupCardData) => m.nextSession.status === "open" && seatsLeft(m.nextSession) > 0 && !isNotYetOpen(m.nextSession);

/** 구역 머리: 얇은 세리프 제목 (+ 전체 보기). 제목 위에 장식 문구를 붙이지 않는다. */
function Head({ title, href, more }: { title: React.ReactNode; href?: string; more?: string }) {
  return (
    <div className="mb-5 flex items-end justify-between gap-3">
      <h2 className="font-display text-[28px] leading-[1.35] font-light break-keep text-foreground sm:text-[46px]">{title}</h2>
      {href && (
        <Link href={href} className="flex min-h-11 shrink-0 items-center gap-1.5 text-[15px] font-bold text-brand hover:underline hover:underline-offset-4">
          {more ?? "전체 보기"}
          <ArrowRight aria-hidden className="size-4" strokeWidth={1.8} />
        </Link>
      )}
    </div>
  );
}

const STEPS = ["지원", "대화와 선정", "아이디어 구체화", "첫 프로그램", "실제 운영", "활동 기록", "반복 운영"];
const BENEFITS = ["첫 프로그램은 참가비 없이 운영해요", "프로필 촬영과 소개 페이지를 함께 만들어요", "기획부터 참가자 모집까지 운영팀이 도와요"];

export default async function Home() {
  const member = await getCurrentMember().catch(() => null);
  const [all, featured, followed, myAlerts, journal, categories, featuredProductsRaw] = await Promise.all([
    listUpcomingMeetups(),
    listFeaturedHosts(6),
    member ? listMyFollowedHosts(member.id).catch(() => []) : Promise.resolve([]),
    member && member.status === "active" ? listMyOpenAlerts() : Promise.resolve([]),
    listPublishedContents({ limit: 1 }).catch(() => []),
    getProviderCategories().catch(() => []),
    listPublicProducts({ sort: "recent", page: 1 }).catch(() => ({ items: [], hasMore: false })),
  ]);
  const featuredProducts = featuredProductsRaw.items.slice(0, 3);
  // 표지 인물: 사진이 있는 메이트를 앞으로
  const people = [...featured].sort((a, b) => Number(Boolean(creatorPhoto(b))) - Number(Boolean(creatorPhoto(a))));
  const loggedIn = Boolean(member && member.status === "active");
  const isCreator = Boolean(member && (member.roles.includes("host") || member.roles.includes("admin")));
  const alertOn = new Set(myAlerts.map((a) => a.session_id));
  const drops = collectDrops(all, isNotYetOpen);
  const followedIds = new Set(followed.map((f) => f.host.user_id));
  const openOnes = all.filter(open);
  const gallery = [...openOnes].sort((a, b) => a.nextSession.starts_at.localeCompare(b.nextSession.starts_at));
  const homeDrops = [...drops]
    .sort((a, b) => Number(followedIds.has(b.meetup.host?.user_id ?? "")) - Number(followedIds.has(a.meetup.host?.user_id ?? "")) || (a.session.opens_at as string).localeCompare(b.session.opens_at as string))
    .slice(0, 3)
    .sort((a, b) => (a.session.opens_at as string).localeCompare(b.session.opens_at as string));
  const repOf = (hostId: string) => all.find((m) => m.host?.user_id === hostId) ?? null;
  const story = journal[0] ?? null;

  return (
    <Blue>
      <SiteHeader />
      <main className="flex-1">
        {/* 분야 탭: 어디서든 한 번에 이동 (로그인 없이 둘러보기) */}
        {categories.length > 0 && (
          <nav aria-label="분야 바로가기" className="no-scrollbar sticky top-16 z-20 overflow-x-auto border-b border-[#e6dccb] bg-[#fbf8f2]/95 backdrop-blur" data-testid="home-category-tabs">
            <ul className="flex w-max min-w-full items-center gap-1 px-4 sm:px-[max(1.5rem,calc((100vw-72rem)/2+1.5rem-0.75rem))]">
              {[{ slug: "", name: "전체" }, ...categories].map((c) => (
                <li key={c.slug || "all"}>
                  <Link href={c.slug ? `/products?category=${c.slug}` : "/products"} className="flex h-12 items-center px-3 text-[15px] font-semibold whitespace-nowrap text-[#3b3128] hover:text-[#8c4a36]">{c.name}</Link>
                </li>
              ))}
              <li><Link href="/packages" className="flex h-12 items-center px-3 text-[15px] font-semibold whitespace-nowrap text-[#8c4a36]">한 번에 요청</Link></li>
            </ul>
          </nav>
        )}

        {/* 1. 대표 문구: 웨딩·행사 전문가 중개 (시안 1: 사진 같은 장면 위에 유리 검색 카드) */}
        <section className="relative isolate flex min-h-[440px] flex-col justify-end overflow-hidden bg-[#3a2a22] px-4 pt-6 pb-6 text-white sm:min-h-[540px] sm:flex-row sm:items-end sm:justify-between sm:gap-10 sm:px-10 sm:pb-16 lg:px-16" data-testid="home-tagline" aria-label="라운디 소개">
          <Scene seed="home-hero" className="-z-10 sc-hall" />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
          <div className="max-w-2xl">
            <h1 className="font-display text-[36px] leading-[1.3] font-light tracking-[-0.03em] break-keep [text-shadow:0_2px_30px_rgba(0,0,0,.35)] sm:text-[64px]">
              <span className="block">결혼식과 행사,</span>
              <span className="block">믿을 수 있는 <span className="gold-text">전문가</span>를 한곳에서.</span>
            </h1>
            <p className="mt-4 hidden max-w-md text-[15px] leading-relaxed break-keep text-white/90 sm:block sm:text-[17px]">
              사회자·축가·사진·영상·플래너까지. 사업자 확인을 마친 전문가에게 날짜를 골라 예약을 요청해요.
            </p>
          </div>
          <div className="mt-6 w-full sm:mt-0 sm:w-[420px] sm:shrink-0" data-testid="home-hero-cta">
            <form action="/products" method="get" className="glass rounded-[22px] p-4 text-white sm:p-5" data-testid="home-search">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="rounded-[14px] border border-white/20 bg-white/15 px-3 py-2">분야
                  <select name="category" className="mt-0.5 block w-full bg-transparent text-[15px] font-semibold text-white outline-none" defaultValue="">
                    <option value="" className="text-black">전체</option>
                    {categories.map((c) => <option key={c.slug} value={c.slug} className="text-black">{c.name}</option>)}
                  </select>
                </label>
                <label className="rounded-[14px] border border-white/20 bg-white/15 px-3 py-2">지역
                  <select name="region" className="mt-0.5 block w-full bg-transparent text-[15px] font-semibold text-white outline-none" defaultValue="">
                    <option value="" className="text-black">전체</option>
                    {BUSINESS_REGIONS.map((r) => <option key={r} value={r} className="text-black">{r}</option>)}
                  </select>
                </label>
              </div>
              <div className="mt-2 flex gap-2">
                <button type="submit" className="flex h-12 flex-1 items-center justify-center rounded-[14px] bg-white text-[15px] font-bold text-[#1d1814]" data-testid="home-products-link-btn">전문가 찾기</button>
                <Link href="/packages" className="flex h-12 flex-1 items-center justify-center rounded-[14px] border border-white/50 text-[15px] font-bold text-white" data-testid="home-packages-link">날짜로 한 번에 요청</Link>
              </div>
              <Link href="/products" className="sr-only" data-testid="home-products-link">행사 상품 보기</Link>
            </form>
          </div>
        </section>

        {/* 흐르는 띠: 어떤 행사든 (장식, 읽기 도구에서는 숨김) */}
        <div aria-hidden className="marquee">
          <div className="marquee-track">
            {[0, 1].map((k) => (
              <span key={k} className="flex shrink-0 items-center gap-10 pr-10">
                {["결혼식", "웨딩 사회", "축가", "스냅·영상", "웨딩플래너", "돌잔치", "기업 행사", "시상식", "워크숍", "송년회", "팬미팅", "개업식"].map((t) => (
                  <span key={t} className="flex items-center gap-10 font-display text-[22px] font-light tracking-[-0.02em] sm:text-[30px]">{t}<i className="size-1.5 rounded-full bg-[#d8b98a]" /></span>
                ))}
              </span>
            ))}
          </div>
        </div>

        {/* 바로가기: 자주 쓰는 곳을 아이콘으로 */}
        <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:mt-16 sm:px-6" aria-label="바로가기" data-testid="home-shortcuts">
          <ul className="grid grid-cols-4 gap-y-6 sm:grid-cols-8">
            {[[Search, "상품 찾기", "/products"], [Layers, "한 번에 요청", "/packages"], [CalendarCheck, "내 예약", "/me/reservations"], [Heart, "저장한 상품", "/saved"], [BookOpen, "저널", "/journal"], [Store, "입점 신청", "/provider/apply"], [ShieldCheck, "이용 안내", "/help"], [Users, "라운디 모임", "/meetups"]].map(([Icon, label, href]) => {
              const I = Icon as typeof Search;
              return (
                <li key={href as string}>
                  <Link href={href as string} className="group flex flex-col items-center gap-2 text-center">
                    <span className="lift-sm flex size-[60px] items-center justify-center rounded-[20px] bg-white text-[#8c4a36] sm:size-[68px]"><I className="size-6" strokeWidth={1.6} /></span>
                    <span className="text-[13px] font-medium text-[#3b3128] sm:text-[14px]">{label as string}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="reveal mx-auto mt-16 w-full max-w-6xl px-4 sm:mt-28 sm:px-6" aria-label="분야별로 찾기">
          <Head title={<>어떤 순간을<br />함께할 분이 필요하세요?</>} href="/products" more="전체 보기" />
          {categories.length > 0 && (
            <ul className="grid auto-rows-[180px] grid-cols-2 gap-3 sm:auto-rows-[230px] sm:grid-cols-4 sm:gap-4" data-testid="home-categories" aria-label="분야별로 찾기">
              {categories.map((c, i) => (
                <li key={c.slug} className={`${i % 3 === 0 ? "col-span-2" : ""} ${i === 0 ? "sm:col-span-2 sm:row-span-2" : i === 3 ? "sm:col-span-2" : "sm:col-span-1"}`}>
                  <Link href={`/products?category=${c.slug}`} className="tile group relative flex h-full items-end justify-between overflow-hidden rounded-[18px] bg-[#3a2a22] p-5 text-white">
                    <Scene seed={c.slug} className="transition-transform duration-700 group-hover:scale-110" />
                    <span aria-hidden className="absolute inset-0 z-[5] bg-gradient-to-t from-black/65 via-black/10 to-transparent" />
                    <span className={`relative z-10 font-display font-light tracking-[-0.02em] [text-shadow:0_2px_16px_rgba(0,0,0,.5)] ${i === 0 ? "text-[28px] sm:text-[42px]" : "text-[21px] sm:text-[24px]"}`}>{c.name}</span>
                    <span aria-hidden className="relative z-10 flex size-10 items-center justify-center rounded-full bg-white/90 text-[#1d1814] transition-transform duration-300 group-hover:translate-x-1 group-hover:-translate-y-1"><ArrowRight className="size-4 -rotate-45" strokeWidth={2} /></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* 믿을 수 있는 이유: 어두운 구역 */}
        <section className="relative mt-20 overflow-hidden bg-[#1d1814] px-4 py-16 text-white sm:mt-32 sm:px-10 sm:py-28" aria-label="라운디가 약속하는 것" data-testid="home-promises">
          <span aria-hidden className="pointer-events-none absolute -top-40 right-[-10%] size-[34rem] rounded-full bg-[#c98c6b]/25 blur-[110px]" />
          <span aria-hidden className="pointer-events-none absolute -bottom-48 left-[-10%] size-[30rem] rounded-full bg-[#d8b98a]/15 blur-[110px]" />
          <div className="relative mx-auto max-w-6xl">
            <h2 className="reveal max-w-2xl font-display text-[30px] leading-[1.35] font-light break-keep text-white sm:text-[52px]">
              소중한 날을 맡기는 일,<br />그래서 <span className="gold-text">확인부터</span> 합니다.
            </h2>
            <ul className="mt-10 grid gap-4 sm:mt-16 sm:grid-cols-3 sm:gap-6">
              {[["01", "사업자 확인", "사업자등록 정보를 운영팀이 확인한 전문가만 목록에 올라요."], ["02", "날짜 기준 예약", "전문가가 열어 둔 날짜만 보여 줘서, 겹치는 예약이 생기지 않아요."], ["03", "예약한 사람만 후기", "행사가 끝난 뒤 실제로 예약한 분만 후기를 남길 수 있어요."]].map(([n, t, d]) => (
                <li key={n} className="reveal glass-dark rounded-[22px] p-6 sm:p-8">
                  <span className="gold-text font-display text-[44px] leading-none font-light sm:text-[56px]">{n}</span>
                  <p className="mt-6 text-[19px] font-semibold text-white">{t}</p>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#e6d9c6]">{d}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {featuredProducts.length > 0 && (
          <section className="reveal mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-32 sm:px-6" data-testid="home-featured" aria-label="지금 예약할 수 있는 전문가">
            <Head title={<>사업자 확인을 마친<br />전문가들이에요</>} href="/products" more="전체 보기" />
            <ul className="grid gap-10 sm:grid-cols-3 sm:gap-7">
              {featuredProducts.map((p) => <li key={p.slug}><ProductCard product={p} /></li>)}
            </ul>
          </section>
        )}

        <section className="mx-auto mt-20 w-full max-w-6xl px-4 sm:mt-32 sm:px-6" data-testid="home-how" aria-label="이용 방법">
          <div className="reveal champagne rounded-[28px] p-6 sm:p-14">
            <Head title="세 단계로 끝나요" />
            <ol className="mt-6 grid gap-8 sm:mt-10 sm:grid-cols-3 sm:gap-10">
              {[["날짜를 골라 요청", "예약 가능한 날짜의 전문가만 보여요."], ["수락 후 금액 합의", "행사에 맞는 최종 금액을 정하고, 연락처를 주고받아요."], ["행사 후 후기", "다음 사람을 위한 후기를 남겨요."]].map(([t, d], i) => (
                <li key={t} className="relative">
                  <span className="font-display text-[64px] leading-none font-extralight text-clay sm:text-[88px]">{i + 1}</span>
                  <span className="mt-3 block text-[19px] font-semibold">{t}</span>
                  <span className="mt-1 block text-[15px] leading-relaxed text-muted-foreground">{d}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* 입점 신청 안내 */}
        <section className="mx-auto mt-6 w-full max-w-6xl px-4 sm:px-6" aria-label="전문가 입점">
          <div className="reveal relative isolate flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[28px] bg-[#2b1f1a] p-7 text-white sm:flex-row sm:items-center sm:p-12">
            <Scene seed="home-provider" className="-z-10 sc-dusk opacity-80" figure={false} />
            <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-black/70 to-black/20" />
            <div>
              <p className="font-display text-[26px] leading-[1.4] font-light break-keep text-white sm:text-[38px]">웨딩·행사 전문가이신가요?</p>
              <p className="mt-2 text-[15px] text-[#efe3d1]">입점은 무료예요. 사업자 확인 후 바로 고객을 만나 보세요.</p>
            </div>
            <Link href="/provider/apply" className="flex h-13 shrink-0 items-center gap-2 rounded-full bg-white px-8 text-[16px] font-bold text-[#1d1814] shadow-[0_14px_30px_-8px_rgba(0,0,0,.5)] transition-transform hover:-translate-y-0.5" data-testid="home-provider-apply">입점 신청하기<ArrowRight className="size-4" /></Link>
          </div>
        </section>

        {/* 라운디 모임(기존 서비스): 아래는 기존 오프라인 프로그램 구역 */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-meetups-intro">
          <Head title="라운디 모임" href="/meetups" more="프로그램 전체 보기" />
          <p className="-mt-2 text-[15px] text-muted-foreground">한 사람의 이야기에서 시작되는 오프라인 프로그램도 계속 열려요.</p>
        </section>

        <div className="mt-6">
          <HomeStage meetups={all} people={people} />
        </div>

        <section className="mx-auto mt-6 w-full max-w-6xl px-4 sm:px-6" data-testid="home-two-paths" aria-label="어떻게 시작할까요">
          <div className="flex flex-col gap-3 sm:max-w-xl">
            <Link href="/meetups" className="flex h-13 items-center justify-center bg-brand text-[16px] font-bold text-white hover:bg-brand/90" data-testid="home-path-join">
              프로그램 둘러보기
            </Link>
            {!isCreator && (
              <Link href="/apply" className="flex h-13 items-center justify-center border border-brand text-[16px] font-bold text-brand hover:bg-soft" data-testid="home-path-host">
                창립 메이트 지원하기
              </Link>
            )}
          </div>
        </section>

        {/* 2. 메이트: 프로그램보다 먼저 그 사람의 이야기를 */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-creators">
          <Head title="이런 사람들이 있어요" href="/hosts" more="메이트 전체 보기" />
          <p className="-mt-3 mb-5 text-[15px] break-keep text-muted-foreground">프로그램보다 먼저, 그 사람의 이야기를 만나요.</p>
          {featured.length > 0 ? (
            <ul className="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
              {featured.map((h) => (
                <li key={h.user_id} className="w-[150px] shrink-0 sm:w-[190px]">
                  <HostCard host={h} representative={repOf(h.user_id)} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="border border-dashed border-border px-5 py-8 text-[15px] leading-relaxed break-keep text-muted-foreground" data-testid="home-creators-empty">
              첫 메이트를 모시고 있어요. 당신의 이야기로 첫 프로그램을 열어 보세요.
            </p>
          )}
        </section>

        {/* 3. 지금 열려 있는 프로그램 + 3분류 */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-open">
          <Head title="지금 열려 있는 프로그램" href="/meetups" more={openOnes.length ? `${openOnes.length}개 · 전체 보기` : "전체 보기"} />
          <ul className="mb-5 flex flex-wrap gap-2" aria-label="분류">
            {PILLARS.map((p) => (
              <li key={p.slug}>
                <Link href={`/meetups?pillar=${p.slug}`} className="inline-flex min-h-11 items-center border border-border bg-card px-4 text-[15px] font-medium hover:border-foreground" data-testid="home-pillar-chip">
                  {p.ko}
                </Link>
              </li>
            ))}
          </ul>
          {gallery.length ? (
            <CompactGrid meetups={gallery} />
          ) : (
            <p className="border border-dashed border-border px-5 py-8 text-[15px] leading-relaxed break-keep text-muted-foreground" data-testid="home-open-empty">
              첫 프로그램을 준비하고 있어요. 그동안 메이트를 먼저 만나 보세요.
            </p>
          )}
        </section>

        {/* 3-1. 준비 중인 프로그램 (열림 시각이 정해진 프로그램이 있을 때만) */}
        {homeDrops.length > 0 && (
          <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-drops">
            <Head title="준비 중인 프로그램" href="/drops" more={`${drops.length}개 · 전체 보기`} />
            <DropList items={homeDrops} alertOn={alertOn} loggedIn={loggedIn} followedIds={followedIds} />
          </section>
        )}

        {/* 4. 메이트의 이야기 (공개된 저널 글이 있을 때만) */}
        {story && (
          <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-journal">
            <Head title="메이트의 이야기" href="/journal" />
            <div className="sm:max-w-md">
              <ContentCard content={story} />
            </div>
          </section>
        )}

        {/* 5. 창립 메이트 모집: 홈에서 한 번 크게 */}
        <section className="mt-16 bg-brand text-white" data-testid="home-host-cta" aria-labelledby="home-host-cta-title">
          <div className="mx-auto w-full max-w-6xl px-4 py-11 sm:px-6 sm:py-16">
            <p className="text-[13px] font-bold text-soft">창립 메이트 모집</p>
            <h2 id="home-host-cta-title" className="font-display mt-2.5 max-w-2xl text-[26px] leading-[1.45] font-light break-keep sm:text-[38px]">
              당신의 취향과 재능을 하나의 프로그램으로 만들어보세요.
            </h2>
            <p className="mt-3.5 max-w-xl text-[15px] leading-relaxed break-keep text-white/90">라운디가 당신의 첫 프로그램과 활동 기록을 함께 만들어요.</p>
            <ul className="mt-5 flex max-w-xl flex-col gap-3">
              {BENEFITS.map((b) => (
                <li key={b} className="flex gap-2.5 text-[15px] leading-snug">
                  <Check aria-hidden className="mt-0.5 size-5 shrink-0 text-soft" strokeWidth={2} />
                  {b}
                </li>
              ))}
            </ul>
            <p className="mt-5 max-w-xl text-[13px] leading-relaxed break-keep text-white/90">{STEPS.join(" → ")}</p>
            <div className="mt-6 flex max-w-sm flex-col gap-3">
              <Link href="/apply" className="flex h-13 items-center justify-center bg-white text-[16px] font-bold text-brand hover:bg-soft">
                창립 메이트 지원하기
              </Link>
              <p className="text-center text-[13px] text-white/90">지원 비용 없음 · 선정 과정이 있어요</p>
              <Link href="/become-a-host" className="flex min-h-11 items-center justify-center text-[15px] font-semibold text-white underline underline-offset-4">
                메이트 안내 보기
              </Link>
            </div>
          </div>
        </section>

        {/* 6. 공간 (준비 중): 사용 허가가 확인된 공간만 소개 */}
        <section className="bg-soft" data-testid="home-spaces">
          <div className="mx-auto w-full max-w-6xl px-4 py-9 sm:px-6 sm:py-12">
            <h2 className="font-display text-[22px] leading-[1.4] font-normal text-brand sm:text-[32px]">프로그램이 열리는 공간</h2>
            <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed break-keep">사용 허가가 확인된 공간만 소개해요. 지금은 준비하고 있어요.</p>
            <Link href="/spaces" className="mt-2 flex min-h-11 w-fit items-center gap-1.5 text-[15px] font-bold text-brand hover:underline hover:underline-offset-4">
              공간 안내 보기
              <ArrowRight aria-hidden className="size-4" strokeWidth={1.8} />
            </Link>
          </div>
        </section>

        {/* 7. 바로가기 */}
        <section className="mx-auto w-full max-w-6xl px-4 pt-8 pb-4 sm:px-6" data-testid="home-how">
          <div className="flex flex-wrap gap-x-5 text-[15px] font-semibold">
            <Link href="/about" className="flex min-h-11 items-center underline-offset-4 hover:underline" data-testid="home-about">라운디 이야기</Link>
            <Link href="/refund" className="flex min-h-11 items-center underline-offset-4 hover:underline">취소·환불 정책</Link>
            <Link href="/help" className="flex min-h-11 items-center underline-offset-4 hover:underline">고객센터</Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
