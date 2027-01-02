import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarPlus, Check, ImagePlus, Tag } from "lucide-react";

import { MatePage } from "@/components/mate/mate-page";
import { NextSteps } from "@/components/mate/next-steps";
import { Go } from "@/components/ui/go";
import { mood } from "@/config/mood";
import { requireActiveMember } from "@/lib/auth/guards";
import { formatDue, formatMonthDay, formatPrice } from "@/lib/format";
import { getProviderEventInvites } from "@/lib/plans/queries";
import { getMyProductDays, getMyProducts } from "@/lib/products/queries";
import { CHANGE_KIND_LABEL, getMyPayments, getProviderChanges, getProviderReservations, getProviderReviews } from "@/lib/products/reservations";
import { nextSteps, replyText, score } from "@/lib/products/performance";
import { addDays, kstToday } from "@/lib/products/schedule";
import { getMyTeamInvites } from "@/lib/products/teams";
import { getMyBusinessStatus, getMyProviderProfile, listMyPortfolio } from "@/lib/providers/queries";
import { workPhotoPath } from "@/lib/storage/images";

export const metadata: Metadata = { title: "메이트 센터" };
export const instant = false;

/** 답을 기다리는 일 한 묶음: 제목과 건수, 가장 가까운 한 건, 확인 버튼 */
function Todo({ title, n, unit = "대기", date, body, href, cta, main, testId }: { title: string; n: number; unit?: string; date?: string; body?: string; href: string; cta: string; /** 가장 먼저 할 일이면 검은 버튼 */ main: boolean; testId?: string }) {
  return (
    <section className="border-b border-border pt-7 pb-7">
      <div className="flex items-start justify-between gap-3"><h2 className="m-h2">{title}</h2><span className="m-badge pt-[2.5px]! pb-[4.5px]!" data-tone="wait" data-testid={testId}>{n}건 {unit}</span></div>
      {date && <p className="m-date mt-3.5">{date}</p>}
      {body && <p className="m-body mt-[3px] break-keep">{body}</p>}
      <Link href={href} className={`btn ${main ? "btn-1 " : ""}m-btn mt-[19px]`}>{cta}</Link>
    </section>
  );
}

/** 메이트 센터 홈: 다음 예약, 답변할 요청, 지금까지 확정된 금액 */
export default async function ProviderHomePage() {
  const member = await requireActiveMember("/provider");
  const profile = await getMyProviderProfile(member.id);
  if (!profile) redirect("/provider/apply");
  const today = kstToday();
  const [portfolio, business, products, allRes, changes, payments, invites, teamInvites, reviews] = await Promise.all([
    listMyPortfolio(member.id), getMyBusinessStatus(), getMyProducts(), getProviderReservations(), getProviderChanges(), getMyPayments().catch(() => new Map()), getProviderEventInvites().catch(() => []), getMyTeamInvites(), getProviderReviews().catch(() => []),
  ]);
  const live = products.filter((p) => p.is_public);
  const openDays = (await Promise.all(live.map((p) => getMyProductDays(p.product_id, today)))).map((d) => d.filter((x) => x.state === "open").length);
  const opened = openDays.some((n) => n > 0);
  const byDay = <T extends { event_day: string }>(l: T[]) => l.toSorted((a, b) => a.event_day.localeCompare(b.event_day));
  const confirmed = allRes.filter((r) => r.status === "accepted");
  const amount = confirmed.reduce((n, r) => n + (payments.get(r.id)?.amount ?? 0), 0); // 확정 예약의 등록·합의 금액 합계 (입금액이 아님)
  const next = byDay(confirmed.filter((r) => !r.is_past))[0];
  const waiting = byDay(allRes.filter((r) => r.status === "requested" && !r.is_past)).sort((a, b) => (a.answer_due_at ?? "").localeCompare(b.answer_due_at ?? "")); // 답변 기한이 먼저 끝나는 것부터
  const change = changes[0];
  const events = invites.filter((i) => i.response === "pending" && i.plan_status === "open").length;
  const teams = teamInvites.filter((t) => t.status === "invited").length;
  const price = (id: string) => { const a = payments.get(id)?.amount; return a == null ? "" : `, ${formatPrice(a)}`; };
  const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
  const marks = new Map<string, "ok" | "wait">();
  for (const r of allRes) if (r.status === "accepted") marks.set(r.event_day, "ok"); else if ((r.status === "requested" || r.status === "awaiting_payment") && !marks.has(r.event_day)) marks.set(r.event_day, "wait");
  const all = score(allRes, payments, []);
  const ready = live.map((p, i) => ({ product_id: p.product_id, title: p.published_title ?? "", is_public: true, openDays: openDays[i] }));
  // 아직 준비 단계("예약 받을 날짜 열기")이면 같은 말을 두 번 하지 않는다
  const tips = opened ? nextSteps(ready, allRes, reviews.filter((r) => !r.is_hidden && !r.provider_reply).length).slice(0, 2) : [];
  const steps = [
    { href: "/provider/profile#work", icon: ImagePlus, label: "작업 사진 3장 이상 올리기", done: portfolio.filter((p) => workPhotoPath(p.url)).length >= 3 },
    { href: "/provider/products", icon: Tag, label: "상품 만들고 심사 받기", done: live.length > 0 },
    { href: "/provider/schedule", icon: CalendarPlus, label: "예약 받을 날짜 열기", done: opened },
  ];

  // 답을 기다리는 고객이 있으면 준비 목록보다 먼저 보여 준다
  const prep = steps.some((s) => !s.done) && (
          <section className="border-b border-border py-7" data-testid="mate-steps">
            <h2 className="m-h2">예약 받을 준비</h2>
            <ul className="mt-2">
              {steps.map((s) => (
                <li key={s.label} className="border-t border-border first:border-t-0">
                  {s.done
                    ? <p className="m-body flex min-h-[52px] items-center gap-3 text-muted-foreground" data-done="true"><Check role="img" aria-label="끝남" className="size-5" strokeWidth={1.75} />{s.label}</p>
                    : <Link href={s.href} className="row min-h-[72px]! gap-4!" data-done="false"><s.icon aria-hidden className="size-9 shrink-0" strokeWidth={1.1} /><span className="flex-1">{s.label}</span><Go /></Link>}
                </li>
              ))}
            </ul>
          </section>
        );

  return (
    <MatePage testId="provider-home" wide>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-x-16 lg:px-5 lg:pt-6">
      <div>
      <Link href={next ? `/provider/reservations?tab=confirmed#r-${next.id}` : "/provider/schedule"} className="card relative flex h-[300px] flex-col justify-end overflow-hidden bg-[#2f2822] px-5 pb-[21px] text-white" data-testid="mate-next">
        <Image src={mood("florals")} alt="" fill priority sizes="(min-width: 640px) 740px, 450px" className="mate-photo object-cover" />
        <span className="absolute inset-0 mate-veil" />
        <span className="relative m-body w5">다음 예약</span>
        <h1 className="relative m-hero mt-1.5 flex items-center gap-2">{next ? formatMonthDay(next.event_day) : "아직 없습니다"}<Go /></h1>
        <span className="relative m-body mt-2 truncate">{next ? `${next.product_title}, ${next.customer_nickname}님` : "예약 받을 날짜를 열어 두면 요청이 들어옵니다."}</span>
      </Link>
      <Link href="/provider/schedule" className="fortnight card" aria-label={`앞으로 2주 일정 보기: 확정 ${days.filter((d) => marks.get(d) === "ok").length}일, 답변 대기 ${days.filter((d) => marks.get(d) === "wait").length}일`} data-testid="mate-fortnight">
        {days.map((d) => <span key={d} aria-hidden data-tone={marks.get(d)} data-today={d === today || undefined}><small>{"일월화수목금토"[new Date(`${d}T00:00:00Z`).getUTCDay()]}</small>{Number(d.slice(8))}</span>)}
      </Link>
      <div className="px-5 lg:px-0">
        {profile.status === "suspended" && <p className="m-note mt-7 bg-notice px-4 py-3" data-testid="provider-suspended">활동이 일시 중지된 상태입니다. 자세한 내용은 알림이나 1:1 문의로 확인해 주세요.</p>}
        {business?.change_pending && <p className="m-note mt-7 bg-notice px-4 py-3">사업자 정보 변경을 심사 중이라 새 판매가 멈춰 있습니다. 확정된 예약은 그대로입니다.</p>}
        {waiting.length + changes.length === 0 && prep}
        {waiting.length > 0 ? (
          <Todo title="답변할 요청" n={waiting.length} testId="provider-waiting-count" date={formatMonthDay(waiting[0].event_day)} body={`${waiting[0].product_title}${price(waiting[0].id)}${waiting[0].answer_due_at ? `. ${formatDue(waiting[0].answer_due_at)}까지 답변` : ""}`} href="/provider/reservations?tab=requests" cta="요청 확인하기" main />
        ) : (
          <section className="border-b border-border py-7"><h2 className="m-h2">답변할 요청</h2><p className="m-body mt-2 text-muted-foreground">지금은 답변할 요청이 없습니다.</p></section>
        )}
        {change && <Todo title="취소·변경 요청" n={changes.length} date={formatMonthDay(change.event_day)} body={`${change.product_title}, ${CHANGE_KIND_LABEL[change.kind]}`} href="/provider/reservations?tab=requests" cta="변경 요청 확인하기" main={waiting.length === 0} />}
        {events > 0 && <Todo title="행사 참여 요청" n={events} href="/provider/events" cta="참여 요청 확인하기" main={waiting.length + changes.length === 0} />}
        {teams > 0 && <Todo title="팀 상품 초대" n={teams} href="/provider/team" cta="초대 확인하기" main={waiting.length + changes.length + events === 0} />}
        {waiting.length + changes.length > 0 && prep}
      </div>
      </div>
      <div className="px-5 lg:px-0">
        {tips.length > 0 && <div className="pt-7 lg:pt-0"><NextSteps tips={tips} /></div>}
        <section className="pt-7" data-testid="provider-stats">
          <h2 className="m-h2">지금까지 확정된 금액</h2>
          <p className="m-num mt-[11px]">{amount.toLocaleString("ko-KR")}원</p>
          <p className="m-note mt-[5px]" data-testid="provider-upcoming-count">확정 예약 {confirmed.length}건의 합계입니다(지난 예약 포함). 입금액은 아닙니다.</p>
          <dl className="ledger mt-4">
            <div><dt>받은 요청</dt><dd>{all.requests}건</dd></div>
            <div><dt>결과가 나온 요청 가운데 확정</dt><dd>{all.rate === null ? "아직 없음" : `${all.rate}%`}</dd></div>
            <div><dt>보통 답하는 데 걸린 시간</dt><dd>{all.replyHours === null ? "아직 없음" : replyText(all.replyHours)}</dd></div>
          </dl>
          <Link href="/provider/performance" className="row border-b border-border" data-testid="to-performance">상품별 성과 보기<Go /></Link>
        </section>
      </div>
      </div>
    </MatePage>
  );
}
