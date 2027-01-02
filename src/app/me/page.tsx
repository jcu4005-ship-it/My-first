import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Bell, CalendarCheck, CircleHelp, Heart, LockKeyhole, MessageCircleQuestion, Settings, SlidersHorizontal, Store, UserRound, type LucideIcon } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { StatusPill } from "@/components/forms/controls";
import { Blue } from "@/components/layout/blue";
import { Programme } from "@/components/plans/programme";
import { SiteHeader } from "@/components/site-header";
import { mood } from "@/config/mood";
import { getCategoryTree } from "@/lib/categories/queries";
import { nameOf } from "@/lib/categories/tree";
import { Thumb } from "@/components/media/thumb";
import { Go } from "@/components/ui/go";
import { requireMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
import { getProductThumbs } from "@/lib/products/public-queries";
import { kstToday } from "@/lib/products/schedule";
import { getMyPayments, getMyReservations, RESERVATION_STATUS_LABEL, type ReservationPayment } from "@/lib/products/reservations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { PrivateForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "마이페이지" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

const ROLE_LABEL = { participant: "고객", host: "메이트", admin: "관리자" } as const;

async function MyPage({ member }: { member: Awaited<ReturnType<typeof requireMember>> }) {
  const supabase = await createSupabaseServerClient();
  const [{ data: profile }, { data: priv }, reservations, payments, { count: unread }, { data: seller }] = await Promise.all([
    supabase.from("profiles").select("nickname, bio, status, created_at").eq("id", member.id).single(),
    supabase.from("profile_private").select("phone, birth_year").eq("user_id", member.id).single(),
    getMyReservations().catch(() => []),
    getMyPayments().catch(() => new Map<string, ReservationPayment>()),
    supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", member.id).is("read_at", null),
    supabase.from("provider_profiles").select("status").eq("user_id", member.id).maybeSingle(),
  ]);
  const today = kstToday();
  const upcoming = reservations
    .filter((r) => (r.status === "requested" || r.status === "awaiting_payment" || r.status === "accepted") && r.event_day >= today)
    .sort((a, b) => a.event_day.localeCompare(b.event_day));
  const next = upcoming[0];
  const daysLeft = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
  const [thumbs, tree] = await Promise.all([getProductThumbs(upcoming.filter((r) => r.event_day === next?.event_day).map((r) => r.product_slug)), getCategoryTree()]);
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const sameDay = upcoming.filter((r) => r.event_day === next?.event_day);
  const menu: { href: string; icon: LucideIcon; label: string; sub: string; dot?: boolean; testId?: string }[] = [
    { href: "/me/reservations", icon: CalendarCheck, label: "내 예약", sub: upcoming.length ? `${upcoming.length}건 예정` : "", testId: "my-reservations-link" },
    { href: "/me/plans", icon: SlidersHorizontal, label: "내 행사 구성", sub: "" },
    { href: "/me/favorites", icon: Heart, label: "저장한 상품", sub: "", testId: "my-favorites-link" },
    { href: "/me/inquiries", icon: MessageCircleQuestion, label: "상품 문의", sub: "", testId: "my-inquiries-link" },
    { href: "/me/notifications", icon: Bell, label: "알림", sub: unread ? `새 알림 ${unread}` : "", dot: Boolean(unread) },
    seller ? { href: "/provider", icon: Store, label: "메이트 센터", sub: "" } : { href: "/join", icon: Store, label: "입점 안내", sub: "" },
    { href: "/help", icon: CircleHelp, label: "고객센터", sub: "" },
    ...(member.roles.includes("admin") ? [{ href: "/admin", icon: Settings, label: "관리자", sub: "" }] : []),
  ];

  return (
    <>
    <SiteHeader />
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-9 px-5 pt-2 pb-16">
      <header>
        <h1 className="flex min-w-0 items-baseline"><span className="truncate" data-testid="me-nickname" title={profile?.nickname}>{shortName(profile?.nickname ?? "")}</span><span className="shrink-0">님</span></h1>
        <p className="mt-1 text-[16px] text-muted-foreground">{member.roles.map((r) => ROLE_LABEL[r]).join(", ")}{joined && `, ${joinedLabel(joined)} 가입`}</p>
        {member.email && <p className="truncate text-[16px] text-muted-foreground" data-testid="me-email">{member.email}</p>}
      </header>
      {member.status !== "active" && (
        <p className="border-l-[3px] border-destructive pl-3 text-[16px] text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      {/* 가장 가까운 행사 한 장: 그날 예약한 직군이 모두 모인다 */}
      {next ? (
        <Programme day={next.event_day} place={daysLeft(next.event_day) === 0 ? "오늘입니다" : `${daysLeft(next.event_day)}일 남았습니다`} title="내 행사" data-testid="next-event">
          <ul className="mt-5">
            {sameDay.map((r) => (
              <li key={r.id} className="programme-line">
                <p className="programme-label"><span>{nameOf(tree.services, thumbs.get(r.product_slug)?.service ?? "") || "예약"}</span><StatusPill tone={r.status === "accepted" ? "ok" : "accent"}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill></p>
                <Link href={`/me/reservations#r-${r.id}`} className="row gap-4! py-2">
                  <Thumb {...thumbs.get(r.product_slug)} size={64} />
                  <span className="min-w-0 flex-1"><span className="block truncate text-[18px] font-semibold!">{r.product_title}</span><span className="block truncate text-[16px] text-muted-foreground">{r.provider_name}</span></span>
                  {payments.get(r.id)?.amount != null && <span className="shrink-0 text-[16px] tabular-nums">{formatPrice(payments.get(r.id)!.amount!)}</span>}
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
          <Link href={`/providers?event=wedding&day=${next.event_day}`} className="row border-t-2 border-[var(--brand)] font-semibold!">이날 예약할 수 있는 메이트 더 찾기<Go /></Link>
        </Programme>
      ) : (
        <Link href="/plan" className="budget mt-0! min-h-[220px]!" data-testid="next-event">
          <Image src={mood("table")} alt="" fill priority sizes="(min-width: 640px) 640px, 100vw" className="object-cover object-[50%_12%]" />
          <span aria-hidden className="photo-veil" />
          <span className="relative"><b className="text-[26px]!">내 행사를 한 장에 모아 보세요</b><span className="text-[16px]!">날짜와 예산을 정하면 필요한 메이트를 함께 구성합니다</span></span>
          <Go />
        </Link>
      )}

      <nav aria-label="내 메뉴">
        <ul className="border-t border-foreground">
          {menu.map(({ href, icon: Icon, label, sub, dot, testId }) => (
            <li key={href} className="border-b border-border"><Link href={href} className="row min-h-[64px]! gap-4!" data-testid={testId}><Icon aria-hidden className="size-6 shrink-0 text-[var(--brand)]" strokeWidth={1.6} /><span className="flex-1 text-[18px]">{label}</span>{sub && <span className={dot ? "m-badge" : "text-[16px] text-muted-foreground"} data-tone={dot ? "wait" : undefined}>{sub}</span>}<Go /></Link></li>
          ))}
        </ul>
      </nav>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <h2>내 정보</h2>
        <div className="mt-3 border-y border-border [&>details+details]:border-t [&>details+details]:border-border">
          <details>
            <summary className="row py-3">
              <UserRound aria-hidden className="size-6 shrink-0 text-[var(--brand)]" strokeWidth={1.6} /><span className="flex-1">공개 프로필 고치기<span className="block text-[14px] text-muted-foreground">닉네임, 소개</span></span>
              <Go />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details>
            <summary className="row py-3">
              <LockKeyhole aria-hidden className="size-6 shrink-0 text-[var(--brand)]" strokeWidth={1.6} /><span className="flex-1">비공개 정보 고치기<span className="block text-[14px] text-muted-foreground">휴대폰, 출생 연도</span></span>
              <Go />
            </summary>
            <div className="pb-4">
              <p className="mb-3 text-xs text-muted-foreground">본인만 볼 수 있으며 메이트에게 공개되지 않습니다.</p>
              <PrivateForm phone={priv?.phone ?? null} birthYear={priv?.birth_year ?? null} />
            </div>
          </details>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <form action={signOutAction}><button type="submit" className="btn">로그아웃하기</button></form>
        <Link href="/me/withdraw" className="btn btn-red">회원 탈퇴하기</Link>
      </div>
    </main>
    </>
  );
}

/** 긴 이름은 "님"이 바로 옆에 붙도록 글자 수로 줄인다 (한글은 영문·숫자보다 두 배 넓다) */
function shortName(name: string) {
  const wide = (c: string) => (/[\u1100-\uffff]/.test(c) ? 2 : 1);
  const chars = [...name];
  if (chars.reduce((n, c) => n + wide(c), 0) <= 16) return name;
  let used = 0;
  return `${chars.filter((c) => (used += wide(c)) <= 14).join("")}…`;
}

export default async function Page() {
  const member = await requireMember("/me");
  return (
    <Blue>
      <MyPage member={member} />
    </Blue>
  );
}
