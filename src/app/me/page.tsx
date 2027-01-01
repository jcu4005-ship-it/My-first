import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CalendarCheck, CircleHelp, Heart, LockKeyhole, Settings, SlidersHorizontal, Store, UserRound, type LucideIcon } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { StatusPill } from "@/components/forms/controls";
import { Blue } from "@/components/layout/blue";
import { Dot } from "@/components/layout/dot";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { DayMark } from "@/components/layout/day-mark";
import { PhotoTop } from "@/components/layout/photo-top";
import { SectionHead } from "@/components/layout/section-head";
import { Thumb } from "@/components/media/thumb";
import { Go } from "@/components/ui/go";
import type { Hue } from "@/config/service-icons";
import { requireMember } from "@/lib/auth/guards";
import { formatMonthDay, formatPrice } from "@/lib/format";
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
  const thumbs = await getProductThumbs(upcoming.slice(0, 3).map((r) => r.product_slug));
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const tiles: { hue: Hue; href: string; icon: LucideIcon; label: string; sub: string; dot?: boolean; testId?: string }[] = [
    { hue: "rose", href: "/me/reservations", icon: CalendarCheck, label: "내 예약", sub: upcoming.length ? `${upcoming.length}건 예정` : "", testId: "my-reservations-link" },
    { hue: "peach", href: "/me/favorites", icon: Heart, label: "저장한 상품", sub: "", testId: "my-favorites-link" },
    { hue: "lilac", href: "/me/plans", icon: SlidersHorizontal, label: "내 행사 구성", sub: "" },
    { hue: "butter", href: "/me/notifications", icon: Bell, label: "알림", sub: unread ? `새 알림 ${unread}` : "", dot: Boolean(unread) },
    seller
      ? { hue: "sage" as const, href: "/provider", icon: Store, label: "메이트 센터", sub: "" }
      : { hue: "sage" as const, href: "/join", icon: Store, label: "입점 안내", sub: "" },
    { hue: "sky", href: "/help", icon: CircleHelp, label: "고객센터", sub: "" },
    ...(member.roles.includes("admin") ? [{ hue: "lilac" as const, href: "/admin", icon: Settings, label: "관리자", sub: "" }] : []),
  ];

  return (
    <>
    <PhotoTop photo="banquet" at="50% 46%" className="h-[300px]!" title={<span className="flex items-center gap-3.5"><span aria-hidden className="grid size-16 shrink-0 place-items-center rounded-full bg-white text-[26px] text-[var(--brand)]">{[...(profile?.nickname ?? "?")][0]}</span><span className="flex min-w-0 items-baseline"><span className="truncate" data-testid="me-nickname" title={profile?.nickname}>{shortName(profile?.nickname ?? "")}</span><span className="shrink-0">님</span></span></span>} sub={<div className="pb-9">
      <p>{member.roles.map((r) => ROLE_LABEL[r]).join(", ")}{joined && `, ${joinedLabel(joined)} 가입`}</p>
      {member.email && <p className="truncate" data-testid="me-email">{member.email}</p>}
    </div>} />
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-8 px-5 pb-16">
      {member.status !== "active" && (
        <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      <div className="relative z-10 -mt-10">
        {next ? (
          <Link href={`/me/reservations#r-${next.id}`} className="ticket" data-testid="next-event">
            <Thumb {...thumbs.get(next.product_slug)} size={84} />
            <span className="min-w-0 flex-1">
              <span className="block text-[15px]">다음 일정, {formatMonthDay(next.event_day)}</span>
              <span className="block text-[28px] leading-[1.25] font-semibold!">{daysLeft(next.event_day) === 0 ? "오늘" : `${daysLeft(next.event_day)}일 남음`}</span>
              <span className="mt-0.5 block truncate text-[16px]">{next.product_title}</span>
            </span>
            <Go />
          </Link>
        ) : (
          <Link href="/plan" className="ticket" data-testid="next-event">
            <span aria-hidden className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/20"><SlidersHorizontal className="size-7" strokeWidth={1.7} /></span>
            <span className="min-w-0 flex-1"><span className="block text-[19px] font-semibold!">예산으로 구성하기</span><span className="block text-[15px] break-keep">금액을 정하면 메이트를 추천합니다</span></span>
            <Go />
          </Link>
        )}
      </div>

      <nav aria-label="내 메뉴" className="icon-menu">
        {tiles.map(({ hue, href, icon: Icon, label, sub, dot, testId }) => (
          <Link key={href} href={href} data-hue={hue} data-testid={testId}><span aria-hidden className="bub"><Icon className="size-7" strokeWidth={1.6} /></span><span>{label}</span>{sub && <span className={dot ? "m-badge" : "text-[14px] font-normal"} data-tone={dot ? "wait" : undefined}>{sub}</span>}</Link>
        ))}
      </nav>

      <section>
        <SectionHead title="다가오는 일정" href={upcoming.length > 0 ? "/me/reservations" : undefined} more="예약 전체 보기" />
        {upcoming.length === 0 ? (
          <EmptyPhoto photo="aisle" at="100% 85%" title="아직 예약이 없습니다"><Link href="/providers" className="btn btn-1 mt-4 w-full">메이트 찾기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-3 flex flex-col gap-3">
            {upcoming.slice(0, 3).map((r) => (
              <li key={r.id}>
                <Link href={`/me/reservations#r-${r.id}`} className="pane flex items-center gap-4 p-3">
                  <DayMark day={r.event_day} />
                  <span className="min-w-0 flex-1">
                    <StatusPill tone={r.status === "accepted" ? "ok" : "accent"}>{RESERVATION_STATUS_LABEL[r.status]}</StatusPill>
                    <span className="mt-1 block truncate text-[16px] leading-snug font-semibold!">{r.product_title}</span>
                    <span className="block truncate text-[15px] text-muted-foreground">{r.provider_name}</span>
                    {payments.get(r.id)?.amount != null && <span className="block text-[16px] font-semibold! text-[var(--brand)]">{formatPrice(payments.get(r.id)!.amount!)}</span>}
                  </span>
                  <Go />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <h2>내 정보</h2>
        <div className="pane mt-3 px-4">
          <details>
            <summary className="row py-3">
              <Dot icon={UserRound} hue="lilac" /><span className="flex-1">공개 프로필 고치기<span className="block text-[14px] text-muted-foreground">닉네임, 소개</span></span>
              <Go />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details>
            <summary className="row py-3">
              <Dot icon={LockKeyhole} hue="sage" /><span className="flex-1">비공개 정보 고치기<span className="block text-[14px] text-muted-foreground">휴대폰, 출생 연도</span></span>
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
