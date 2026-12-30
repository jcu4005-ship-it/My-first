import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Heart, Layers, Bell, LayoutDashboard, Settings, ShieldCheck, Store, Ticket } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Blue } from "@/components/layout/blue";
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
const sheet = "rounded-xl border border-border bg-card";

function Heading({ children, href, linkLabel }: { children: React.ReactNode; href?: string; linkLabel?: string }) {
  return (
    <div className="mb-2.5 flex items-end justify-between px-1">
      <h2 className="text-[19px] font-bold">{children}</h2>
      {href && (
        <Link href={href} className="text-[13px] text-muted-foreground hover:text-foreground">
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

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

  const tiles = [
    { href: "/me/reservations", label: "내 예약", sub: `${upcoming.length}건`, icon: Ticket },
    { href: "/me/plans", label: "내 행사 구성", sub: "저장한 구성", icon: Layers },
    { href: "/me/notifications", label: "알림", sub: unread ? `새 알림 ${unread}` : "새 알림 없음", icon: Bell, dot: Boolean(unread) },
    { href: "/me/favorites", label: "저장한 상품", sub: "관심 상품", icon: Heart },
    seller
      ? { href: "/provider", label: "전문가 공간", sub: "상품·예약 관리", icon: LayoutDashboard }
      : { href: "/provider/apply", label: "전문가 입점", sub: "입점 신청하기", icon: Store },
    ...(member.roles.includes("admin") ? [{ href: "/admin", label: "관리자", sub: "운영 화면", icon: ShieldCheck }] : []),
  ];

  return (
    <div className="flex flex-col gap-7">
      {/* 1. 내 카드 */}
      <section data-dark className="-mx-4 -mt-6 rounded-b-[24px] bg-[#1b2636] px-4 pt-7 pb-6 text-white sm:mx-0 sm:mt-0 sm:rounded-2xl sm:px-6">
        <div className="flex items-center gap-3.5">
          <span aria-hidden className="flex size-14 shrink-0 items-center justify-center rounded-full bg-[#e9d7c5] font-display text-2xl text-[#1b2636]">
            {profile?.nickname?.slice(0, 1)}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate font-sans! text-[20px]! font-semibold!" data-testid="me-nickname">{profile?.nickname}</h1>
            <p className="mt-0.5 truncate text-[13px] text-white/85">
              {member.roles.map((r) => ROLE_LABEL[r]).join(" · ")}
              {joined && ` · 가입 ${joinedLabel(joined)}`}
            </p>
            {member.email && <p className="mt-0.5 truncate text-[13px] text-white/85" data-testid="me-email">로그인 이메일 · {member.email}</p>}
          </div>
          <a href="#my-info" aria-label="프로필 수정" className="flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-white/10"><Settings aria-hidden className="size-5" strokeWidth={1.7} /></a>
        </div>
        <dl className="mt-5 grid grid-cols-3 divide-x divide-white/15 rounded-xl bg-[#2a3648] py-3.5 text-center">
          {[["응답 대기", upcoming.filter((r) => r.status === "requested").length], ["확정 예약", upcoming.filter((r) => r.status === "accepted").length], ["지난 행사", reservations.filter((r) => r.status === "accepted" && r.event_day < today).length]].map(([k, v]) => (
            <div key={k}><dt className="text-[13px] text-white/85">{k}</dt><dd className="mt-0.5 text-[17px] font-semibold">{v}건</dd></div>
          ))}
        </dl>
      </section>
      {member.status !== "active" && (
        <p className="-mt-3 rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      {/* 2. 다가오는 예약 */}
      <section data-testid="me-upcoming">
        <Heading href="/me/reservations" linkLabel="전체 보기">다음 일정</Heading>
        {upcoming.length === 0 ? (
          <div className="rounded-xl border-[1.5px] border-dashed border-border bg-card/60 px-5 py-6 text-center text-sm text-muted-foreground">
            아직 예약이 없어요.
            <Link href="/products" className="mt-2 block font-semibold text-forest underline-offset-4 hover:underline">
              전문가 둘러보기
            </Link>
          </div>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {upcoming.slice(0, 3).map((r) => (
              <li key={r.id}>
                <Link href="/me/reservations" className="block rounded-xl border border-border bg-white p-4 hover:border-[#1b2636]" data-testid="me-next">
                  <span className="text-[13px] text-muted-foreground">{RESERVATION_STATUS_LABEL[r.status]} · {formatDate(r.event_day)}</span>
                  <span className="mt-1 block text-[16px] leading-snug font-semibold break-keep">{r.product_title}</span>
                  <span className="mt-1 block text-[14px] text-muted-foreground">{r.provider_name}{payments.get(r.id)?.amount != null ? ` · ${formatPrice(payments.get(r.id)!.amount!)}` : ""}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* 3. 바로가기 */}
      <nav aria-label="바로가기" className={`grid gap-2 ${tiles.length > 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-3"}`}>
        {tiles.map(({ href, label, sub, icon: Icon, ...rest }) => (
          <Link key={href} href={href} className={`flex flex-col px-3 py-3.5 ${sheet}`}>
            <Icon aria-hidden className="size-[22px] text-forest" strokeWidth={1.7} />
            <span className="mt-2 text-[13.5px] font-bold">
              {label}
              {"dot" in rest && rest.dot && <span aria-hidden className="ml-1 inline-block size-[7px] rounded-full bg-clay align-middle" />}
            </span>
            <span className="text-[11.5px] text-muted-foreground">{sub}</span>
          </Link>
        ))}
      </nav>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <Heading>내 정보</Heading>
        <div className={`divide-y divide-dashed divide-border px-4 ${sheet}`}>
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium">
              공개 프로필 (닉네임·소개)
              <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details className="group py-1">
            <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-sm font-medium">
              비공개 정보 (휴대폰·출생 연도)
              <ChevronRight aria-hidden className="size-4 text-muted-foreground transition-transform group-open:rotate-90" />
            </summary>
            <div className="pb-4">
              <p className="mb-3 text-xs text-muted-foreground">본인만 볼 수 있으며 전문가에게 공개되지 않습니다.</p>
              <PrivateForm phone={priv?.phone ?? null} birthYear={priv?.birth_year ?? null} />
            </div>
          </details>
        </div>
      </section>

      <div className="-mt-2 flex items-center justify-between px-1 text-[12.5px] text-muted-foreground">
        <form action={signOutAction}>
          <button type="submit" className="hover:text-foreground hover:underline">로그아웃</button>
        </form>
        <span className="flex gap-4">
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
