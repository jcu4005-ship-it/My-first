import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, CalendarCheck, ChevronRight, Heart, MessageCircle, Sparkles } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Blue } from "@/components/layout/blue";
import { DayMark } from "@/components/layout/day-mark";
import { SectionHead } from "@/components/layout/section-head";
import { SiteHeader } from "@/components/site-header";
import { mood } from "@/config/mood";
import { requireMember } from "@/lib/auth/guards";
import { formatPrice } from "@/lib/format";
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
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const tiles: { href: string; label: string; sub: string; dot?: boolean }[] = [
    { href: "/me/notifications", label: "알림", sub: unread ? `새 알림 ${unread}` : "새 알림 없음", dot: Boolean(unread) },
    seller
      ? { href: "/provider", label: "전문가 공간", sub: "상품·예약 관리" }
      : { href: "/provider/apply", label: "전문가 입점", sub: "입점 신청하기" },
    ...(member.roles.includes("admin") ? [{ href: "/admin", label: "관리자", sub: "운영 화면" }] : []),
  ];

  const quick = [
    { href: "/me/reservations", label: "예약내역", icon: CalendarCheck },
    { href: "/me/favorites", label: "관심상품", icon: Heart },
    { href: "/me/plans", label: "행사 구성", icon: Sparkles },
    { href: "/me/support", label: "문의하기", icon: MessageCircle },
  ];

  return (
    <div className="flex flex-col gap-9">
      <section className="relative">
        <span aria-hidden className="absolute -top-16 -right-24 size-[210px] rounded-full bg-[#4a403b] opacity-60" />
        <span aria-hidden className="absolute -top-6 -right-24 size-[170px] rounded-full bg-[#6b5e58] opacity-50" />
        <h1 className="relative text-[27px]!">안녕하세요,<br /><span className="break-all" data-testid="me-nickname">{profile?.nickname}</span><span className="font-normal">님</span></h1>
        <p className="relative mt-2 text-[13px] text-muted-foreground">{member.roles.map((r) => ROLE_LABEL[r]).join(" · ")}{joined && ` · 가입 ${joinedLabel(joined)}`}</p>
        {member.email && <p className="relative truncate text-[13px] text-muted-foreground" data-testid="me-email">로그인 이메일 · {member.email}</p>}
        <Link href="/me/reservations" className="relative mt-7 flex h-[156px] overflow-hidden rounded-2xl bg-card" data-testid="me-upcoming">
          <span className="relative z-10 flex flex-1 flex-col p-5"><span className="text-[15px]">예정된 예약</span><span className="mt-1 text-[26px] font-semibold">{upcoming.length}<span className="ml-0.5 text-[16px]">건</span></span><span className="mt-auto inline-flex items-center gap-1.5 text-[14px]">더보기 <ArrowRight aria-hidden className="size-4" strokeWidth={1.6} /></span></span>
          <span className="relative w-[56%]"><Image src={mood("pair")} alt="" fill sizes="300px" className="object-cover object-[50%_18%]" /><span aria-hidden className="absolute inset-0 bg-linear-to-r from-[#2c231f] to-transparent to-50%" /></span>
        </Link>
        <nav aria-label="바로가기" className="mt-3.5 grid grid-cols-4 gap-2.5">
          {quick.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="flex h-[96px] flex-col items-center justify-center gap-2.5 rounded-2xl bg-card text-[13px] hover:bg-[#3a2d27]"><Icon aria-hidden className="size-[22px]" strokeWidth={1.6} />{label}</Link>)}
        </nav>
      </section>
      {member.status !== "active" && (
        <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      <section>
        <SectionHead title="다가오는 일정" href={upcoming.length > 0 ? "/me/reservations" : undefined} srMore="예약 더보기" />
        {upcoming.length === 0 ? (
          <p className="mt-3 rounded-2xl bg-card p-5 text-[15px] text-muted-foreground">아직 예약이 없어요. <Link href="/providers" className="font-medium text-foreground underline underline-offset-4">전문가 둘러보기</Link></p>
        ) : (
          <ul className="mt-2 flex flex-col gap-3">
            {upcoming.slice(0, 3).map((r) => {
              const left = Math.round((Date.parse(`${r.event_day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
              return (
                <li key={r.id}>
                  <Link href="/me/reservations" className="flex items-center gap-4 rounded-2xl bg-card p-4">
                    <DayMark day={r.event_day} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] text-[#ecd3c9]">{left === 0 ? "오늘" : `${left}일 남음`} · {RESERVATION_STATUS_LABEL[r.status]}</span>
                      <span className="mt-0.5 block text-[16px] leading-snug font-semibold tracking-[-0.03em] break-keep">{r.product_title}</span>
                      <span className="mt-0.5 block text-[14px] text-muted-foreground">{r.provider_name}{payments.get(r.id)?.amount != null ? ` · ${formatPrice(payments.get(r.id)!.amount!)}` : ""}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <nav aria-label="내 메뉴" className="rounded-2xl bg-card px-5 py-2">
        {tiles.map(({ href, label, sub, dot }) => (
          <Link key={href} href={href} className="flex min-h-[56px] items-center gap-3 text-[16px]">
            <span className="flex-1 font-medium">{label}</span><span className={dot ? "text-[14px] font-semibold text-[#ecd3c9]" : "text-[14px] text-muted-foreground"}>{sub}</span><ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </Link>
        ))}
      </nav>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <h2>내 정보</h2>
        <div className="mt-3 rounded-2xl bg-card px-5 py-2">
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between min-h-12 text-[16px] font-medium">
              공개 프로필 (닉네임·소개)
              <ChevronRight aria-hidden className="size-5 text-muted-foreground transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between min-h-12 text-[16px] font-medium">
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
    <Blue className="dark-page">
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 overflow-x-clip px-5 pt-5 pb-28">
        <MyPage member={member} />
      </main>
    </Blue>
  );
}
