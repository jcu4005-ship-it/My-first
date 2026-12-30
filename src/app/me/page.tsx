import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { LogoSymbol } from "@/components/brand/logo";
import { Blue } from "@/components/layout/blue";
import { DayMark } from "@/components/layout/day-mark";
import { SiteHeader } from "@/components/site-header";
import { requireMember } from "@/lib/auth/guards";
import { formatDate, formatPrice } from "@/lib/format";
import { kstToday } from "@/lib/products/schedule";
import { getMyPayments, getMyReservations, RESERVATION_STATUS_LABEL, type ReservationPayment } from "@/lib/products/reservations";
import { createSupabaseServerClient } from "@/lib/supabase/server";

import { PrivateForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "마이페이지" };

// 권한 확인이 끝나기 전에는 응답을 시작하지 않음 → 권한 없으면 HTTP 403
export const instant = false;

const ROLE_LABEL = { participant: "고객", host: "전문가", admin: "관리자" } as const;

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
    .filter((r) => (r.status === "requested" || r.status === "accepted") && r.event_day >= today)
    .sort((a, b) => a.event_day.localeCompare(b.event_day));
  const next = upcoming[0];
  const left = next ? Math.round((Date.parse(`${next.event_day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : 0;
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const tiles: { href: string; label: string; sub: string; dot?: boolean }[] = [
    { href: "/me/reservations", label: "내 예약", sub: `${upcoming.length}건` },
    { href: "/me/plans", label: "내 행사 구성", sub: "저장한 구성" },
    { href: "/me/notifications", label: "알림", sub: unread ? `새 알림 ${unread}` : "새 알림 없음", dot: Boolean(unread) },
    { href: "/me/favorites", label: "저장한 상품", sub: "관심 상품" },
    seller
      ? { href: "/provider", label: "전문가 공간", sub: "상품·예약 관리" }
      : { href: "/provider/apply", label: "전문가 입점", sub: "입점 신청하기" },
    ...(member.roles.includes("admin") ? [{ href: "/admin", label: "관리자", sub: "운영 화면" }] : []),
  ];

  return (
    <div className="flex flex-col gap-12">
      {/* 1. 다음 행사까지 남은 날 */}
      <section data-dark className="relative -mx-4 -mt-6 overflow-hidden bg-[#1b2636] px-4 pt-8 pb-9 text-white sm:-mx-6 sm:-mt-10 sm:px-6 sm:pt-12" data-testid="me-upcoming">
        <LogoSymbol className="absolute -right-16 -bottom-20 w-64 text-white opacity-[0.07]" />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="truncate text-[20px]! leading-snug! font-bold! tracking-[-0.03em]!" data-testid="me-nickname">{profile?.nickname}</h1>
            <p className="truncate text-[13px] text-[#d5dae2]">{member.roles.map((r) => ROLE_LABEL[r]).join(" · ")}{joined && ` · 가입 ${joinedLabel(joined)}`}</p>
            {member.email && <p className="truncate text-[13px] text-[#d5dae2]" data-testid="me-email">로그인 이메일 · {member.email}</p>}
          </div>
          <a href="#my-info" className="shrink-0 py-1 text-[14px] font-semibold underline underline-offset-4">프로필 수정</a>
        </div>
        {next ? (
          <Link href="/me/reservations" className="relative mt-12 block" data-testid="me-next">
            <span className="block text-[15px]">{RESERVATION_STATUS_LABEL[next.status]}, {formatDate(next.event_day)}</span>
            <span className="mt-1 block text-[clamp(84px,27vw,132px)] leading-[0.92] font-extrabold tracking-[-0.075em] tabular-nums">{left === 0 ? "오늘" : <>{left}<span className="ml-2 text-[0.36em] tracking-[-0.04em]">일 남음</span></>}</span>
            <span className="mt-4 block text-[20px] leading-snug font-bold tracking-[-0.03em] break-keep">{next.product_title}</span>
            <span className="block text-[15px] text-[#d5dae2]">{next.provider_name}{payments.get(next.id)?.amount != null ? `, ${formatPrice(payments.get(next.id)!.amount!)}` : ""}</span>
          </Link>
        ) : (
          <div className="relative mt-12">
            <p className="text-[clamp(32px,9.4vw,48px)] leading-[1.18] font-extrabold tracking-[-0.055em] break-keep">아직 예약이 없어요</p>
            <Link href="/products" className="mt-4 inline-flex min-h-11 items-center text-[16px] font-bold text-[#e9d7c5] underline decoration-2 underline-offset-[6px]">전문가 둘러보기</Link>
          </div>
        )}
      </section>
      {member.status !== "active" && (
        <p className="-mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      {/* 2. 그다음 일정 */}
      {upcoming.length > 1 && (
        <section>
          <h2>그다음 일정</h2>
          <ul className="mt-5 flex flex-col gap-7">
            {upcoming.slice(1, 4).map((r) => (
              <li key={r.id}>
                <Link href="/me/reservations" className="group flex items-start gap-3">
                  <DayMark day={r.event_day} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[18px] leading-snug font-bold tracking-[-0.03em] break-keep group-hover:underline group-hover:underline-offset-4">{r.product_title}</span>
                    <span className="mt-0.5 block text-[14px] text-muted-foreground">{r.provider_name}, {RESERVATION_STATUS_LABEL[r.status]}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 3. 바로가기: 큰 글자 차례 */}
      <nav aria-label="바로가기" className="flex flex-col">
        {tiles.map(({ href, label, sub, dot }) => (
          <Link key={href} href={href} className="group flex min-h-[60px] items-baseline justify-between gap-4 py-2">
            <span className="text-[27px] font-extrabold tracking-[-0.05em] group-hover:underline group-hover:decoration-[3px] group-hover:underline-offset-[6px]">{label}</span>
            <span className={dot ? "text-[15px] font-bold" : "text-[15px] text-muted-foreground"}>{sub}</span>
          </Link>
        ))}
      </nav>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <h2>내 정보</h2>
        <div className="mt-3">
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between min-h-12 text-[16px] font-semibold">
              공개 프로필 (닉네임·소개)
              <ChevronRight aria-hidden className="size-5 text-muted-foreground transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between min-h-12 text-[16px] font-semibold">
              비공개 정보 (휴대폰·출생 연도)
              <ChevronRight aria-hidden className="size-5 text-muted-foreground transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-4">
              <p className="mb-3 text-xs text-muted-foreground">본인만 볼 수 있으며 전문가에게 공개되지 않습니다.</p>
              <PrivateForm phone={priv?.phone ?? null} birthYear={priv?.birth_year ?? null} />
            </div>
          </details>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 text-[14px] text-muted-foreground">
        <form action={signOutAction}>
          <button type="submit" className="hover:text-foreground hover:underline">로그아웃</button>
        </form>
        <span className="flex flex-wrap gap-x-4 gap-y-2">
          <Link href="/me/reservations" className="hover:text-foreground hover:underline" data-testid="my-reservations-link">내 예약</Link>
          <Link href="/me/favorites" className="hover:text-foreground hover:underline" data-testid="my-favorites-link">관심 상품</Link>
          <Link href="/help" className="hover:text-foreground hover:underline">고객센터</Link>
          <Link href="/me/withdraw" className="hover:text-foreground hover:underline">회원 탈퇴하기</Link>
        </span>
      </div>
    </div>
  );
}

export default async function Page() {
  const member = await requireMember("/me");
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        <MyPage member={member} />
      </main>
    </Blue>
  );
}
