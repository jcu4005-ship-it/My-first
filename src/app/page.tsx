import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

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
      <h2 className="font-display text-[24px] leading-[1.4] font-normal break-keep text-brand sm:text-[36px]">{title}</h2>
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
  const [all, featured, followed, myAlerts, journal, categories] = await Promise.all([
    listUpcomingMeetups(),
    listFeaturedHosts(6),
    member ? listMyFollowedHosts(member.id).catch(() => []) : Promise.resolve([]),
    member && member.status === "active" ? listMyOpenAlerts() : Promise.resolve([]),
    listPublishedContents({ limit: 1 }).catch(() => []),
    getProviderCategories().catch(() => []),
  ]);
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
        {/* 1. 대표 문구: 웨딩·행사 전문가 중개 (2026-12 사업 방향 전환) */}
        <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14" data-testid="home-tagline" aria-label="라운디 소개">
          <h1 className="font-display text-[34px] leading-[1.38] font-light tracking-[-0.02em] break-keep text-brand sm:text-[56px]">
            결혼식과 행사,<br />믿을 수 있는 전문가를 한곳에서.
          </h1>
          <p className="mt-4 max-w-xl text-[16px] leading-relaxed break-keep text-muted-foreground">
            사회자·축가·사진·영상·플래너까지. 사업자 확인을 마친 전문가에게 날짜를 골라 예약을 요청해요.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:max-w-xl sm:flex-row" data-testid="home-hero-cta">
            <Link href="/products" className="flex h-13 shrink-0 items-center sm:flex-1 justify-center bg-brand text-[16px] font-bold text-white hover:bg-brand/90" data-testid="home-products-link">행사 상품 보기</Link>
            <Link href="/packages" className="flex h-13 shrink-0 items-center sm:flex-1 justify-center border border-brand text-[16px] font-bold text-brand hover:bg-soft" data-testid="home-packages-link">한 번에 요청하기</Link>
          </div>
          {categories.length > 0 && (
            <ul className="mt-6 flex flex-wrap gap-2" data-testid="home-categories" aria-label="분야별로 찾기">
              {categories.map((c) => (
                <li key={c.slug}><Link href={`/products?category=${c.slug}`} className="inline-flex min-h-11 items-center border px-4 text-[15px] hover:border-foreground">{c.name}</Link></li>
              ))}
            </ul>
          )}
        </section>

        <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:px-6" data-testid="home-how" aria-label="이용 방법">
          <Head title="이렇게 진행돼요" />
          <ol className="grid gap-3 sm:grid-cols-3">
            {[["날짜를 골라 요청", "마음에 드는 전문가의 예약 가능한 날짜를 골라 요청을 보내요."], ["수락과 금액 합의", "전문가가 수락하면 행사에 맞는 최종 금액을 정하고, 연락처를 주고받아요."], ["행사 후 후기", "행사가 끝나면 후기를 남겨 다음 사람에게 도움을 줘요."]].map(([t, d], i) => (
              <li key={t} className="border p-4">
                <p className="text-sm text-muted-foreground">{i + 1}단계</p>
                <p className="mt-1 font-semibold">{t}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{d}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">웨딩·행사 전문가이신가요? <Link href="/provider/apply" className="font-semibold text-brand underline underline-offset-4" data-testid="home-provider-apply">입점 신청하기</Link></p>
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
