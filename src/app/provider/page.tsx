import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BadgeCheck, CalendarCheck, CirclePlus, Sparkles, Users } from "lucide-react";

import { DayMark } from "@/components/layout/day-mark";
import { SectionHead } from "@/components/layout/section-head";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { formatDateTime } from "@/lib/format";
import { getProviderEventInvites } from "@/lib/plans/queries";
import { getMyBookingCapacity } from "@/lib/products/queries";
import { getMyPayments, getProviderReservations } from "@/lib/products/reservations";
import { getMyTeamInvites } from "@/lib/products/teams";
import { getCategoryTree, getMyProviderCategories } from "@/lib/categories/queries";
import { groupCategories, nameOf } from "@/lib/categories/tree";
import { VERIFICATION_LABEL, getMyBusinessStatus, getMyProviderProfile, listMyPortfolio } from "@/lib/providers/queries";

import { EventTypesForm } from "./event-types-form";
import { CapacityForm } from "./capacity-form";

export const metadata: Metadata = { title: "메이트 공간" };
export const instant = false;

/** 메이트 공간: 판매 현황, 할 일, 입점 상태와 공개 프로필 */
export default async function ProviderHomePage() {
  const member = await requireActiveMember("/provider");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [tree, portfolio, business, mine] = await Promise.all([getCategoryTree(), listMyPortfolio(member.id), getMyBusinessStatus(), getMyProviderCategories()]);
  const category = nameOf(tree.services, profile.category_slug);
  const [allRes, payments, invites, teamInvites, capacity] = await Promise.all([getProviderReservations(), getMyPayments().catch(() => new Map()), getProviderEventInvites().catch(() => []), getMyTeamInvites(), getMyBookingCapacity()]);
  const confirmed = allRes.filter((r) => r.status === "accepted");
  const amount = confirmed.reduce((n, r) => n + (payments.get(r.id)?.amount ?? 0), 0); // 확정 예약의 등록·합의 금액 합계 (입금액이 아님)
  const eventWaiting = invites.filter((i) => i.response === "pending" && i.plan_status === "open").length;
  const teamWaiting = teamInvites.filter((t) => t.status === "invited").length;
  const waiting = allRes.filter((r) => r.status === "requested").length; // 응답을 기다리는 예약 요청
  const todo = waiting + eventWaiting + teamWaiting;
  const schedule = confirmed.filter((r) => !r.is_past).sort((a, b) => a.event_day.localeCompare(b.event_day));
  const upcoming = schedule.length; // 다가오는 확정 예약

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pt-5 pb-10 sm:px-8 sm:pt-10" data-testid="provider-home">
        <p className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#dfe9fa] px-3 text-[13px] font-medium text-[#1f56ab]"><BadgeCheck aria-hidden className="size-4" />메이트 모드</p>
        <h1 className="mt-4 text-[27px]!">안녕하세요,<br />{profile.display_name}님!</h1>
        <p className="mt-1 text-[14px] text-muted-foreground">{category}{todo > 0 ? ` · 답변을 기다리는 일 ${todo}건` : ""}</p>
        {profile.status === "suspended" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-suspended">
            활동이 일시 중지된 상태예요. 자세한 내용은 알림이나 1:1 문의로 확인해 주세요.
          </p>
        )}
        <section data-dark className="mt-6 rounded-2xl bg-[#151010] p-6 text-white" data-testid="provider-stats">
          <p className="text-[15px]">확정 거래 금액</p>
          <p className="mt-1 text-[30px] leading-tight font-semibold tracking-[-0.03em] tabular-nums">{amount.toLocaleString("ko-KR")}<span className="ml-0.5 text-[17px]">원</span></p>
          <dl className="mt-5 flex gap-7 text-[14px]">
            {[["확정 예약", `${confirmed.length}건`], ["취소", `${allRes.filter((r) => r.status === "cancelled").length}건`], ["정산", "추후 안내"]].map(([k, v]) => <div key={k}><dt className="text-[13px] text-muted-foreground">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
        </section>
        <p className="mt-2 text-[13px] text-muted-foreground">등록·합의한 금액의 합계예요. 수수료와 정산 방식은 아직 정해지지 않았어요.</p>
        <nav aria-label="메이트 메뉴" className="mt-7 grid grid-cols-4 gap-2">
          {([["/provider/products", "상품 관리", 0, CirclePlus], ["/provider/reservations", "예약 관리", waiting, CalendarCheck], ["/provider/events", "행사 요청", eventWaiting, Sparkles], ["/provider/team", "팀 상품", teamWaiting, Users]] as const).map(([href, label, n, Icon]) => (
            <Link key={href} href={href} className="group text-center text-[13px] font-medium"><span className="relative mx-auto mb-2 flex size-16 items-center justify-center rounded-[24px] bg-[#f1e4de] group-hover:bg-[#ecd3c9]"><Icon aria-hidden className="size-6" strokeWidth={1.6} />{n > 0 && <span className="absolute -top-1 -right-1 min-w-5 rounded-full bg-[#a8452f] px-1 text-[12px] leading-5 text-white">{n}<span className="sr-only">건 답변 필요</span></span>}</span>{label}</Link>
          ))}
        </nav>
        <section className="mt-10">
          <SectionHead title="다가오는 일정" href="/provider/reservations" srMore="예약 더보기" />
          {schedule.length === 0 ? <p className="mt-2 rounded-2xl bg-[#f1e4de] p-5 text-[15px]">확정된 일정이 아직 없어요.</p> : (
            <ul className="mt-2 flex flex-col gap-3">
              {schedule.slice(0, 3).map((r) => <li key={r.id} className="flex items-center gap-4 rounded-2xl bg-[#f1e4de] p-4"><DayMark day={r.event_day} /><span className="min-w-0"><span className="block text-[16px] leading-snug font-semibold tracking-[-0.03em] break-keep">{r.product_title}</span><span className="block text-[14px] text-[#5a4d47]">{r.customer_nickname} 고객님</span></span></li>)}
            </ul>
          )}
        </section>
        <section id="capacity" className="mt-10 scroll-mt-20 border p-5" data-testid="provider-capacity">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">하루 예약 가능 수</p>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            내 모든 상품과 참여 중인 팀 상품을 합쳐 하루에 확정할 수 있는 예약 수예요. 혼자 활동하면 1건으로 두고, 여러 팀이나 인력을 운영할 때만 늘려 주세요.
          </p>
          {profile.status === "suspended" ? <p className="mt-3 text-sm">하루 {capacity}건</p> : <CapacityForm capacity={capacity} />}
        </section>
        <section className="mt-3 border p-5" data-testid="provider-categories">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">내 직군과 활동 행사</p>
          <p className="mt-2 text-sm">{[profile.category_slug, ...(mine?.services ?? []).filter((s) => s !== profile.category_slug)].map((s) => nameOf(tree.services, s)).join(", ")}</p>
          <p className="mt-1 text-sm text-muted-foreground">직군을 더하거나 빼려면 <Link href="/me/support" className="underline underline-offset-4">1:1 문의</Link>로 알려 주세요. 필요한 서류를 확인한 뒤 바꿔 드려요.</p>
          {profile.status === "approved" && <EventTypesForm groups={groupCategories(tree.events, ["open", "coming_soon"], mine?.events)} selected={mine?.events ?? []} />}
        </section>
        <section className="mt-3 border p-5" data-testid="provider-profile-summary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-[17px] font-semibold tracking-[-0.03em]">{profile.display_name}</p>
            <span className="text-xs text-muted-foreground">{category} · {VERIFICATION_LABEL[profile.verification_level] ?? profile.verification_level}</span>
          </div>
          {profile.headline && <p className="mt-2 text-sm">{profile.headline}</p>}
          {profile.regions.length > 0 && <p className="mt-2 text-xs text-muted-foreground">활동 지역: {profile.regions.join(", ")}</p>}
          {profile.bio && <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{profile.bio}</p>}
        </section>

        <section className="mt-3 border p-5" data-testid="provider-business-summary">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">사업자 확인</p>
          {business ? (
            <>
              <p className="mt-2 text-sm">사업자 확인 완료 (운영팀 수동 확인) · {formatDateTime(business.verified_at)}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {BUSINESS_TYPE_LABEL[business.business_type]} · {business.legal_name} · {business.masked_number}
              </p>
              {business.change_pending ? (
                <p className="mt-3 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-change-pending">
                  사업자 정보 변경을 심사 중이에요. 결과가 나올 때까지 새 판매가 멈춰 있고, 이미 확정된 예약은 그대로예요.
                </p>
              ) : !business.can_sell ? (
                <p className="mt-3 text-sm text-muted-foreground">지금은 판매할 수 없는 상태예요. 운영팀에 문의해 주세요.</p>
              ) : null}
              <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/business">사업자 정보 보기·변경 신청</Link></Button>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">사업자 확인 정보가 없어요. 운영팀에 문의해 주세요.</p>
          )}
        </section>

        <section className="mt-3 border p-5">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">포트폴리오 {portfolio.length}개</p>
          {portfolio.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">아직 등록된 작품이 없어요.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2 text-sm" data-testid="provider-portfolio-list">
              {portfolio.map((p) => (
                <li key={p.id}>
                  <a href={p.url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{p.title || p.url}</a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mt-3 border p-5" data-testid="provider-products-summary">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">내 상품</p>
          <p className="mt-2 text-sm text-muted-foreground">상품을 만들어 심사를 요청하면 운영팀이 확인하고, 승인된 상품이 고객에게 보여요.</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/products">상품 관리</Link></Button>
        </section>

        <section className="mt-3 border p-5" data-testid="provider-reservations-summary">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">받은 예약</p>
          <p className="mt-2 text-sm text-muted-foreground">고객이 보낸 예약 요청을 수락하거나 거절해요. 예약 가능한 날짜는 상품 관리에서 정해요.</p>
          {waiting > 0 && <p className="mt-2 text-sm font-semibold" data-testid="provider-waiting-count">응답을 기다리는 요청 {waiting}건</p>}
          <p className="mt-1 text-sm text-muted-foreground" data-testid="provider-upcoming-count">다가오는 확정 예약 {upcoming}건</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/reservations">예약 요청 보기</Link></Button>
        </section>
        <section className="mt-3 border p-5" data-testid="provider-reviews-summary">
          <p className="text-[17px] font-semibold tracking-[-0.03em]">받은 후기</p>
          <p className="mt-2 text-sm text-muted-foreground">행사가 끝난 뒤 고객이 남긴 후기를 보고 답글을 달 수 있어요.</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/reviews">후기 보기</Link></Button>
        </section>
        <Button asChild variant="outline" className="mt-6"><Link href="/me">마이페이지로</Link></Button>
      </main>
      <SiteFooter />
    </>
  );
}
