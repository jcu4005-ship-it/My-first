import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { requireActiveMember } from "@/lib/auth/guards";
import { BUSINESS_TYPE_LABEL } from "@/lib/business/business-number";
import { formatDateTime } from "@/lib/format";
import { getProviderEventInvites } from "@/lib/plans/queries";
import { getMyPayments, getProviderReservations } from "@/lib/products/reservations";
import { getMyTeamInvites } from "@/lib/products/teams";
import { VERIFICATION_LABEL, getMyBusinessStatus, getMyProviderProfile, getProviderCategories, listMyPortfolio } from "@/lib/providers/queries";

export const metadata: Metadata = { title: "전문가 공간" };
export const instant = false;

/** 전문가 공간: 판매 현황, 할 일, 입점 상태와 공개 프로필 */
export default async function ProviderHomePage() {
  const member = await requireActiveMember("/provider");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const [categories, portfolio, business] = await Promise.all([getProviderCategories(), listMyPortfolio(member.id), getMyBusinessStatus()]);
  const category = categories.find((c) => c.slug === profile.category_slug)?.name ?? profile.category_slug;
  const [allRes, payments, invites, teamInvites] = await Promise.all([getProviderReservations(), getMyPayments().catch(() => new Map()), getProviderEventInvites().catch(() => []), getMyTeamInvites()]);
  const confirmed = allRes.filter((r) => r.status === "accepted");
  const amount = confirmed.reduce((n, r) => n + (payments.get(r.id)?.amount ?? 0), 0); // 확정 예약의 등록·합의 금액 합계 (입금액이 아님)
  const eventWaiting = invites.filter((i) => i.response === "pending" && i.plan_status === "open").length;
  const teamWaiting = teamInvites.filter((t) => t.status === "invited").length;
  const waiting = allRes.filter((r) => r.status === "requested").length; // 응답을 기다리는 예약 요청
  const upcoming = allRes.filter((r) => r.status === "accepted" && !r.is_past).length; // 다가오는 확정 예약

  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 py-10 sm:px-8" data-testid="provider-home">
        <h1 className="font-display">전문가 공간</h1>
        {profile.status === "suspended" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-suspended">
            활동이 일시 중지된 상태예요. 자세한 내용은 알림이나 1:1 문의로 확인해 주세요.
          </p>
        )}
        <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-4" data-testid="provider-stats">
          {[["확정 예약", `${confirmed.length}건`], ["취소된 예약", `${allRes.filter((r) => r.status === "cancelled").length}건`], ["확정 거래 금액", amount.toLocaleString("ko-KR") + "원"], ["정산 예정", "추후 안내"]].map(([k, v]) => (
            <div key={k} className="bg-white p-4"><dt className="text-sm text-muted-foreground">{k}</dt><dd className="mt-1 text-lg font-bold">{v}</dd></div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-muted-foreground">거래 금액은 등록·합의한 금액의 합계예요. 수수료와 정산 방식은 아직 정해지지 않았어요.</p>
        <nav aria-label="전문가 메뉴" className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[["/provider/reservations", "예약 관리", waiting], ["/provider/events", "참여할 수 있는 행사", eventWaiting], ["/provider/products", "내 상품", 0], ["/provider/team", "팀 상품", teamWaiting]].map(([href, label, n]) => (
            <Link key={href} href={href as string} className="flex min-h-14 items-center justify-between rounded-xl border border-border bg-white px-4 py-3 text-[15px] font-semibold hover:border-[#1b2636]">{label}{Number(n) > 0 && <span className="ml-2 rounded-full bg-[#1b2636] px-2 text-sm text-white">{n}<span className="sr-only">건 답변 필요</span></span>}</Link>
          ))}
        </nav>
        <section className="mt-8 border p-5" data-testid="provider-profile-summary">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">{profile.display_name}</p>
            <span className="text-xs text-muted-foreground">{category} · {VERIFICATION_LABEL[profile.verification_level] ?? profile.verification_level}</span>
          </div>
          {profile.headline && <p className="mt-2 text-sm">{profile.headline}</p>}
          {profile.regions.length > 0 && <p className="mt-2 text-xs text-muted-foreground">활동 지역: {profile.regions.join(", ")}</p>}
          {profile.bio && <p className="mt-4 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">{profile.bio}</p>}
        </section>

        <section className="mt-6 border p-5" data-testid="provider-business-summary">
          <p className="font-semibold">사업자 확인</p>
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

        <section className="mt-6 border p-5">
          <p className="font-semibold">포트폴리오 {portfolio.length}개</p>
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

        <section className="mt-6 border p-5" data-testid="provider-products-summary">
          <p className="font-semibold">내 상품</p>
          <p className="mt-2 text-sm text-muted-foreground">상품을 만들어 심사를 요청하면 운영팀이 확인하고, 승인된 상품이 고객에게 보여요.</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/products">상품 관리</Link></Button>
        </section>

        <section className="mt-6 border p-5" data-testid="provider-reservations-summary">
          <p className="font-semibold">받은 예약</p>
          <p className="mt-2 text-sm text-muted-foreground">고객이 보낸 예약 요청을 수락하거나 거절해요. 예약 가능한 날짜는 상품 관리에서 정해요.</p>
          {waiting > 0 && <p className="mt-2 text-sm font-semibold" data-testid="provider-waiting-count">응답을 기다리는 요청 {waiting}건</p>}
          <p className="mt-1 text-sm text-muted-foreground" data-testid="provider-upcoming-count">다가오는 확정 예약 {upcoming}건</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/reservations">예약 요청 보기</Link></Button>
        </section>
        <section className="mt-6 border p-5" data-testid="provider-reviews-summary">
          <p className="font-semibold">받은 후기</p>
          <p className="mt-2 text-sm text-muted-foreground">행사가 끝난 뒤 고객이 남긴 후기를 보고 답글을 달 수 있어요.</p>
          <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/provider/reviews">후기 보기</Link></Button>
        </section>
        <Button asChild variant="outline" className="mt-6"><Link href="/me">마이페이지로</Link></Button>
      </main>
      <SiteFooter />
    </>
  );
}
