import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowRight, CalendarDays, Check, MapPin } from "lucide-react";

import { SeatCircle } from "@/components/brand/seat-circle";
import { HostCard } from "@/components/hosts/host-card";
import { Blue } from "@/components/layout/blue";
import { SampleBadge, seatsLeft } from "@/components/meetups/badges";
import { CompactGrid, hostVerified, seatLine } from "@/components/meetups/circle-card";
import { collectDrops, DropList } from "@/components/meetups/drop-list";
import { SiteFooter } from "@/components/site-footer";
import { HomeStage } from "@/components/home/home-stage";
import { SiteHeader } from "@/components/site-header";
import { HomeProofs, VerifiedChip } from "@/components/trust/proofs";
import { getCurrentMember } from "@/lib/auth/session";
import { formatPrice, ticketDate } from "@/lib/format";
import { creatorPhoto, hostHref } from "@/lib/hosting/avatar";
import { listMyFollowedHosts } from "@/lib/hosting/follows";
import { isNotYetOpen } from "@/lib/meetups/drops";
import { listMyOpenAlerts } from "@/lib/meetups/open-alerts";
import { getHost, listCategories, listFeaturedHosts, listUpcomingMeetups, type MeetupCardData } from "@/lib/meetups/queries";
import { refundNowLine } from "@/lib/payments/refund-policy";
import { getHostReviewSummaries } from "@/lib/reviews/queries";

/*
 * 홈 (드롭 × 모닥불 원 · 블루 디자인 시스템, 2026-11-21)
 * 1. 처음 온 사람이 바로 이해: 무엇을 하는 곳인지 + 믿을 이유(심사·결제/환불)
 * 2. 시그니처 원(콘텐츠보다 작게) + 메이트 이름·분야를 크게
 * 3. 지금 열린 원 · 메이트 · 운영 방식(아이보리)
 * 숫자·후기는 실제 데이터만. 예전 잡지형 메인은 /about.
 */
export const instant = false;

// 지금 신청할 수 있는 원: 모집 중 + 자리 있음 + 열림 시각이 지났거나 없음
const open = (m: MeetupCardData) => m.nextSession.status === "open" && seatsLeft(m.nextSession) > 0 && !isNotYetOpen(m.nextSession);
/** 많이 찬 순, 같으면 가까운 일정 */
const byFill = (a: MeetupCardData, b: MeetupCardData) =>
  b.nextSession.reserved_count / b.nextSession.capacity - a.nextSession.reserved_count / a.nextSession.capacity ||
  a.nextSession.starts_at.localeCompare(b.nextSession.starts_at);

/** 섹션 머리: 작은 영문 라벨 + 얇은 세리프 제목 + 굵은 선 (고급 매거진 스타일) */
function Head({ en, title, href, more }: { en: string; title: React.ReactNode; href?: string; more?: string }) {
  return (
    <div className="mb-6">
      <p className="cap text-brand">{en}</p>
      <div className="mt-2 flex items-end justify-between gap-3">
        <h2 className="font-display text-[28px] leading-[1.2] break-keep sm:text-[46px]">{title}</h2>
        {href && (
          <Link href={href} className="cap cap-kr flex shrink-0 items-center gap-1.5 pb-1.5 hover:underline hover:underline-offset-4">
            {more ?? "전체 보기"}
            <ArrowRight aria-hidden className="size-3.5" strokeWidth={1.4} />
          </Link>
        )}
      </div>
      <div className="mt-4 border-t border-foreground" />
    </div>
  );
}

export default async function Home() {
  const member = await getCurrentMember().catch(() => null);
  const [all, categories, featured, followed, myAlerts] = await Promise.all([
    listUpcomingMeetups(),
    listCategories(),
    listFeaturedHosts(6),
    member ? listMyFollowedHosts(member.id).catch(() => []) : Promise.resolve([]),
    member && member.status === "active" ? listMyOpenAlerts() : Promise.resolve([]),
  ]);
  // 표지 인물: 사진이 있는 메이트를 앞으로
  const people = [...featured].sort((a, b) => Number(Boolean(creatorPhoto(b))) - Number(Boolean(creatorPhoto(a))));
  const loggedIn = Boolean(member && member.status === "active");
  const isCreator = Boolean(member && (member.roles.includes("host") || member.roles.includes("admin")));
  const alertOn = new Set(myAlerts.map((a) => a.session_id));
  // 곧 열리는 원 (열림 시각이 정해진 회차, 가까운 순 3개 — 팔로우한 메이트 것이 있으면 먼저)
  const drops = collectDrops(all, isNotYetOpen);
  const followedIds = new Set(followed.map((f) => f.host.user_id));
  const openOnes = all.filter(open);
  // 첫 화면 원: 팔로우한 메이트의 열린 원 → 신청할 수 있는(샘플 아닌) 원 중 많이 찬 것 → 샘플이라도
  const hero =
    openOnes.find((m) => !m.is_sample && m.host && followedIds.has(m.host.user_id)) ??
    [...openOnes].filter((m) => !m.is_sample).sort(byFill)[0] ??
    [...openOnes].sort(byFill)[0] ??
    null;
  const fromFollowed = Boolean(hero?.host && followedIds.has(hero.host.user_id));
  const gallery = [...openOnes].sort((a, b) => a.nextSession.starts_at.localeCompare(b.nextSession.starts_at));
  const homeDrops = [...drops]
    .sort((a, b) => Number(followedIds.has(b.meetup.host?.user_id ?? "")) - Number(followedIds.has(a.meetup.host?.user_id ?? "")) || (a.session.opens_at as string).localeCompare(b.session.opens_at as string))
    .slice(0, 3)
    .sort((a, b) => (a.session.opens_at as string).localeCompare(b.session.opens_at as string));
  const names = Object.fromEntries(categories.map((c) => [c.slug, c.name]));
  const repOf = (hostId: string) => all.find((m) => m.host?.user_id === hostId) ?? null;
  const [heroHost, trust] = await Promise.all([
    hero?.host ? getHost(hero.host.user_id).catch(() => null) : Promise.resolve(null),
    getHostReviewSummaries([...gallery, ...(hero ? [hero] : [])].flatMap((m) => (m.host ? [m.host.user_id] : []))),
  ]);

  const s = hero?.nextSession;
  const d = s ? ticketDate(s.starts_at) : null;
  const line = s ? seatLine(s) : null;
  const face = hero ? (hero.host && creatorPhoto(hero.host)) || hero.cover_image_url : null;
  const heroTrust = hero?.host ? trust[hero.host.user_id] : undefined;

  return (
    <Blue>
      <SiteHeader />
      <main className="flex-1">
        {/* 0-1. 대표 문구: 처음 온 사람이 무엇을 하는 곳인지 바로 알 수 있게 (2026-12 대표 확정) */}
        <section className="mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6 sm:pt-14" data-testid="home-tagline" aria-label="라운디 소개">
          <p className="font-display text-[30px] leading-[1.3] font-light break-keep sm:text-[46px]">한 사람의 이야기에서 시작되는 오프라인 모임</p>
          <p className="mt-4 max-w-xl text-[15px] leading-relaxed break-keep text-muted-foreground">메이트가 여는 프로그램을 둘러보고, 마음에 드는 자리에 신청해 보세요.</p>
        </section>

        {/* 1. 첫 화면: 설명 문구 없이 지금 열리는 프로그램과 그 메이트가 먼저 (2026-12 개편) */}
        <HomeStage meetups={all} people={people} />

        {/* 1-0. 두 갈래 입구: 참가자는 프로그램으로, 메이트가 되고 싶은 사람은 지원으로 (이미 메이트·관리자는 참가자 쪽만) */}
        <section className="mx-auto mt-8 w-full max-w-6xl px-4 sm:px-6" data-testid="home-two-paths" aria-label="어떻게 시작할까요">
          <div className={`grid gap-3 ${isCreator ? "" : "sm:grid-cols-2"}`}>
            <Link href="/meetups" className="block border border-foreground p-5 sm:p-6" data-testid="home-path-join">
              <span className="text-[12.5px] text-muted-foreground">참가자라면</span>
              <b className="font-display mt-1 block text-[22px] leading-snug">참여하고 싶어요</b>
              <span className="mt-1.5 block text-[14.5px] leading-relaxed break-keep text-muted-foreground">새로운 취향을 만나는 프로그램을 둘러봐요.</span>
              <span className="mt-4 inline-flex items-center gap-1.5 text-[14.5px] font-bold underline underline-offset-4">프로그램 보러 가기 <ArrowRight aria-hidden className="size-4" /></span>
            </Link>
            {!isCreator && (
              <Link href="/apply" className="block border border-brand bg-brand p-5 text-white sm:p-6" data-testid="home-path-host">
                <span className="text-[12.5px] text-white/80">메이트라면</span>
                <b className="font-display mt-1 block text-[22px] leading-snug">열고 싶어요</b>
                <span className="mt-1.5 block text-[14.5px] leading-relaxed break-keep text-white/90">내 취향과 전문성으로 나만의 프로그램을 열어요.</span>
                <span className="mt-4 inline-flex items-center gap-1.5 text-[14.5px] font-bold underline underline-offset-4">3분 지원하기 <ArrowRight aria-hidden className="size-4" /></span>
              </Link>
            )}
          </div>
        </section>

        {/* 1-1. 이번 주 열리는 자리: 큰 사진 갤러리 */}
        <section className="mx-auto mt-10 w-full max-w-6xl px-4 sm:px-6" data-testid="home-open">
          <Head en="이번 주" title="지금 신청할 수 있는 프로그램" href="/meetups" more={`${openOnes.length}개 · 전체 보기`} />
          {gallery.length ? (
            <CompactGrid meetups={gallery} />
          ) : (
            <p className="rounded-[20px] border border-dashed border-border px-5 py-8 text-center text-[15px] text-muted-foreground">지금 열린 프로그램이 아직 없어요.</p>
          )}
        </section>

        {/* 4. 메이트 */}
        {featured.length > 0 && (
          <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-creators">
            <div className="mb-0">
              <Head en="메이트" title="프로그램을 여는 메이트" href="/hosts" />
            </div>
            <div className="grid grid-cols-3 gap-x-2.5 gap-y-5 sm:grid-cols-4 sm:gap-x-4 lg:grid-cols-6">
              {featured.map((h) => (
                <HostCard key={h.user_id} host={h} representative={repOf(h.user_id)} />
              ))}
            </div>
          </section>
        )}

        {/* 2-1. 곧 열리는 원 (열림 시각이 정해진 원이 있을 때만) */}
        {homeDrops.length > 0 && (
          <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-drops">
            <div className="mb-0">
              <Head en="준비 중" title="준비 중인 프로그램" href="/drops" more={`${drops.length}개 · 전체 보기`} />
            </div>
            <DropList items={homeDrops} alertOn={alertOn} loggedIn={loggedIn} followedIds={followedIds} />
          </section>
        )}

        {/* 2. 메이트 얼굴 카드 + 시그니처 원 */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-circle">
          <Head en="내 자리" title={hero ? (fromFollowed ? "팔로우한 메이트의 프로그램에 자리가 있어요" : "당신 자리가 비어 있어요") : "곧 첫 프로그램이 열려요"} />
          {hero && s && d && line ? (
            <div className="grid overflow-hidden border border-border bg-card md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
              <div className="relative min-h-[260px] bg-navy-2 md:min-h-[340px]">
                {face && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={face} alt={hero.host ? `${hero.host.display_name} 메이트 사진` : ""} className="absolute inset-0 size-full object-cover object-[50%_12%]" />
                )}
                {!face && (
                  <span aria-hidden className="absolute inset-0 flex items-center justify-center font-display text-[9rem] font-bold text-white/10">
                    {hero.host?.display_name.slice(0, 1)}
                  </span>
                )}
                <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#252b33]/95 via-[#252b33]/45 to-transparent" />
                {hero.host && (
                  <Link href={hostHref(hero.host)} className="group absolute inset-x-4 bottom-4 flex items-end justify-between gap-2 text-white" data-testid="home-host">
                    <span className="flex flex-col">
                      <span className="font-display text-[30px] leading-tight font-bold tracking-[-0.02em] group-hover:underline group-hover:underline-offset-4 sm:text-[34px]">{hero.host.display_name}</span>
                      <span className="text-[15px] text-white/90">
                        {[heroHost?.occupation || hero.host.occupation, heroHost?.expertise?.slice(0, 2).join(" · ")].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {hostVerified(heroHost ?? hero.host) && <VerifiedChip />}
                  </Link>
                )}
              </div>
              <div className="min-w-0 p-5 sm:p-7">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2 text-[19px] leading-snug font-bold tracking-[-0.02em] sm:text-[21px]">
                      {hero.title}
                      {hero.is_sample && <SampleBadge />}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden className="size-4" strokeWidth={1.7} />{d.md} ({d.wd}) {d.time}</span>
                      <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" strokeWidth={1.7} />{s.area}</span>
                    </p>
                  </div>
                  <div className="w-[72px] shrink-0 sm:w-[96px]">
                    <SeatCircle capacity={s.capacity} taken={s.reserved_count} you={hero.is_sample ? false : "open"} face={face} initial={hero.host?.display_name.slice(0, 1)} />
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                  <b className="font-num text-[19px]">{hero.price > 0 ? formatPrice(hero.price) : "무료"}</b>
                  <span className="rounded-full border border-gold bg-gold/25 px-3 py-1 text-[14px] font-bold text-forest" data-testid="home-seat-line">
                    {line.text}
                  </span>
                </div>
                {heroTrust && heroTrust.count > 0 && heroTrust.avg != null && (
                  <p className="mt-2 text-[14px] text-muted-foreground">★ {heroTrust.avg.toFixed(1)} · 이 메이트 후기 {heroTrust.count}개</p>
                )}
                {!line.closed && !line.notOpen && (
                  <p className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-[14.5px] leading-snug" data-testid="home-refund-line">
                    <Check aria-hidden className="mt-0.5 size-4.5 shrink-0 text-forest" strokeWidth={2.6} />
                    <span><b>{refundNowLine(s.starts_at)}</b></span>
                  </p>
                )}
                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
                  <Link
                    href={`/meetups/${hero.id}#booking`}
                    className="inline-flex h-13 items-center justify-center rounded-xl bg-gold px-7 text-[16px] font-bold text-gold-ink hover:bg-gold/90"
                    data-testid="home-cta"
                  >
                    {hero.is_sample ? "자세히 보기" : "자리 신청"}
                  </Link>
                  {hero.host && (
                    <Link href={hostHref(hero.host)} className="inline-flex h-13 items-center justify-center rounded-xl border border-border px-6 text-[15px] font-semibold hover:border-foreground/50">
                      메이트 소개 보기
                    </Link>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <p className="rounded-[20px] border border-border bg-card p-5 text-[15px] leading-relaxed text-muted-foreground">
              곧 첫 프로그램이 열려요. 메이트를 팔로우하면 새 프로그램이 열릴 때 알려 드려요.
            </p>
          )}
        </section>

        {/* 2-0. 신청하기 전에, 직접 확인하세요 (약속 옆에 증거) */}
        <section className="mx-auto mt-12 w-full max-w-6xl px-4 sm:px-6">
          <Head en="신청 전에" title="신청하기 전에, 직접 확인하세요" />
          <HomeProofs startsAt={hero?.nextSession.starts_at ?? null} />
        </section>

        {/* 5. 바로가기 (설명 글은 두지 않음 — 소개는 SNS에서) */}
        <section className="mx-auto mt-14 w-full max-w-6xl px-4 sm:px-6" data-testid="home-how">
          <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-5 text-[15px] font-semibold">
            <Link href="/about" className="underline-offset-4 hover:underline" data-testid="home-about">라운디 이야기</Link>
            <Link href="/refund" className="underline-offset-4 hover:underline">취소·환불 정책</Link>
            <Link href="/help" className="underline-offset-4 hover:underline">고객센터</Link>
            <Link href="/become-a-host" className="underline-offset-4 hover:underline">메이트 혜택</Link>
          </div>
        </section>

        {/* 6. 메이트 모집 (메이트 확보가 지금 가장 중요) */}
        <section className="mx-auto mt-16 w-full max-w-6xl px-4 sm:px-6" data-testid="home-host-cta" aria-labelledby="home-host-cta-title">
          <div className="border-t border-foreground pt-8">
            <p className="cap-kr text-[13px] font-semibold text-brand">— 메이트 모집</p>
            <h2 id="home-host-cta-title" className="font-display mt-3 text-[28px] leading-[1.3] font-light break-keep sm:text-[36px]">
              당신만의 세계가 있다면,<br />
              <span className="it-serif text-brand">먼저 들려주세요.</span>
            </h2>
            <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
              전문가가 아니어도 괜찮아요. 지원은 3분이면 끝나고 입장료는 없어요. 소개와 첫 프로그램은 운영팀이 함께 다듬어요.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <Button asChild size="lg">
                <Link href="/apply">메이트 지원하기</Link>
              </Button>
              <Link href="/become-a-host" className="text-[15px] font-semibold underline underline-offset-4">메이트 안내 보기</Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </Blue>
  );
}
