import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Check, ChevronRight } from "lucide-react";

import { DayMark } from "@/components/layout/day-mark";
import { SectionHead } from "@/components/layout/section-head";
import { MateHeader } from "@/components/mate/mate-header";
import { SiteFooter } from "@/components/site-footer";
import { requireActiveMember } from "@/lib/auth/guards";
import { getProviderEventInvites } from "@/lib/plans/queries";
import { getMyProductDays, getMyProducts } from "@/lib/products/queries";
import { getMyPayments, getProviderChanges, getProviderReservations } from "@/lib/products/reservations";
import { kstToday } from "@/lib/products/schedule";
import { getMyTeamInvites } from "@/lib/products/teams";
import { getMyBusinessStatus, getMyProviderProfile, listMyPortfolio } from "@/lib/providers/queries";
import { workPhotoPath } from "@/lib/storage/images";

export const metadata: Metadata = { title: "메이트 센터" };
export const instant = false;

const row = "flex min-h-[56px] items-center gap-3 border-t text-[16px]";

/** 메이트 센터 홈: 오늘 답할 일, 시작 준비, 다가오는 일정, 거래 현황 */
export default async function ProviderHomePage() {
  const member = await requireActiveMember("/provider");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const today = kstToday();
  const [portfolio, business, products, allRes, changes, payments, invites, teamInvites] = await Promise.all([
    listMyPortfolio(member.id), getMyBusinessStatus(), getMyProducts(), getProviderReservations(), getProviderChanges(), getMyPayments().catch(() => new Map()), getProviderEventInvites().catch(() => []), getMyTeamInvites(),
  ]);
  const live = products.filter((p) => p.is_public);
  const opened = (await Promise.all(live.map((p) => getMyProductDays(p.product_id, today)))).some((d) => d.some((x) => x.state === "open"));
  const confirmed = allRes.filter((r) => r.status === "accepted");
  const amount = confirmed.reduce((n, r) => n + (payments.get(r.id)?.amount ?? 0), 0); // 확정 예약의 등록·합의 금액 합계 (입금액이 아님)
  const waiting = allRes.filter((r) => r.status === "requested").length;
  const schedule = confirmed.filter((r) => !r.is_past).sort((a, b) => a.event_day.localeCompare(b.event_day));
  const todo = [
    { href: "/provider/reservations", label: "예약 요청", n: waiting, testId: "provider-waiting-count" },
    { href: "/provider/reservations", label: "취소·날짜 변경 요청", n: changes.length },
    { href: "/provider/events", label: "행사 참여 요청", n: invites.filter((i) => i.response === "pending" && i.plan_status === "open").length },
    { href: "/provider/team", label: "팀 상품 초대", n: teamInvites.filter((t) => t.status === "invited").length },
  ].filter((t) => t.n > 0);
  const photos = portfolio.filter((p) => workPhotoPath(p.url)).length;
  const steps = [
    { href: "/provider/profile#work", label: "작업 사진 3장 이상 올리기", done: photos >= 3 },
    { href: "/provider/products", label: "상품 만들고 심사 받기", done: live.length > 0 },
    { href: "/provider/schedule", label: "예약 받을 날짜 열기", done: opened },
  ];

  return (
    <>
      <MateHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-8 pb-14 sm:px-6 lg:pt-12" data-testid="provider-home">
        <p className="text-[15px] text-muted-foreground">{profile.display_name}님</p>
        <h1 className="mt-1">{todo.length > 0 ? "답변을 기다리는 일이 있어요" : "오늘 답할 일은 없어요"}</h1>
        {profile.status === "suspended" && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground" data-testid="provider-suspended">활동이 일시 중지된 상태예요. 자세한 내용은 알림이나 1:1 문의로 확인해 주세요.</p>
        )}
        {business?.change_pending && (
          <p className="mt-6 bg-notice px-4 py-3 text-sm text-notice-foreground">사업자 정보 변경을 심사 중이라 새 판매가 멈춰 있어요. 확정된 예약은 그대로예요.</p>
        )}
        <div className="lg:grid lg:grid-cols-2 lg:gap-16">
          <div>
            {todo.length > 0 && (
              <nav aria-label="답할 일" className="mt-6 border-b" data-testid="mate-todo">
                {todo.map((t) => <Link key={t.label} href={t.href} className={row} data-testid={t.testId}><span className="flex-1">{t.label}</span><span className="w5">{t.n}건</span><ChevronRight aria-hidden className="size-4 text-muted-foreground" /></Link>)}
              </nav>
            )}
            {steps.some((s) => !s.done) && (
              <section className="mt-10" data-testid="mate-steps">
                <h2>예약 받을 준비</h2>
                <ul className="mt-3 border-b">
                  {steps.map((s) => <li key={s.label}><Link href={s.href} className={row} data-done={s.done}><span className="flex size-5 items-center justify-center">{s.done ? <Check role="img" aria-label="끝남" className="size-5" strokeWidth={1.6} /> : <span className="size-3 border border-muted-foreground" />}</span><span className={`flex-1 ${s.done ? "text-muted-foreground" : ""}`}>{s.label}</span><ChevronRight aria-hidden className="size-4 text-muted-foreground" /></Link></li>)}
                </ul>
              </section>
            )}
            <section className="mt-10">
              <SectionHead title="다가오는 일정" href="/provider/schedule" more="달력 보기" srMore="일정 달력 보기" />
              <p className="mt-1 text-[14px] text-muted-foreground" data-testid="provider-upcoming-count">확정 예약 {schedule.length}건</p>
              {schedule.length > 0 && (
                <ul className="mt-3">
                  {schedule.slice(0, 3).map((r) => <li key={r.id} className="border-t"><Link href={`/provider/reservations#r-${r.id}`} className="flex items-center gap-4 py-4"><DayMark day={r.event_day} /><span className="min-w-0"><span className="block text-[16px] break-keep">{r.product_title}</span><span className="block text-[14px] text-muted-foreground">{r.customer_nickname} 고객님</span></span></Link></li>)}
                </ul>
              )}
            </section>
          </div>
          <div>
            <section className="mt-10 lg:mt-6" data-testid="provider-stats">
              <h2>확정 거래 금액</h2>
              <p className="serif mt-2 text-[36px] leading-tight tabular-nums">{amount.toLocaleString("ko-KR")}<span className="ml-0.5 text-[17px]">원</span></p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">확정된 예약의 등록·합의 금액을 더한 값이에요. 입금된 돈이 아니에요. 수수료와 정산 방식은 정해지면 알려 드려요.</p>
            </section>
            <nav aria-label="더 보기" className="mt-10 border-b">
              {([["/provider/events", "행사 참여 요청"], ["/provider/team", "팀 상품"], ["/provider/reviews", "받은 후기"], ["/provider/business", "사업자 정보"], ["/me/support", "운영팀에 문의"], ["/me", "마이페이지"]] as const).map(([href, label]) => <Link key={href} href={href} className={row}><span className="flex-1">{label}</span><ChevronRight aria-hidden className="size-4 text-muted-foreground" /></Link>)}
            </nav>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
