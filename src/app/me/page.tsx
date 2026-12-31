import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { signOutAction } from "@/app/(auth)/actions";
import { Blue } from "@/components/layout/blue";
import { DayMark } from "@/components/layout/day-mark";
import { SectionHead } from "@/components/layout/section-head";
import { SiteHeader } from "@/components/site-header";
import { Go } from "@/components/ui/go";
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
    .filter((r) => (r.status === "requested" || r.status === "accepted") && r.event_day >= today)
    .sort((a, b) => a.event_day.localeCompare(b.event_day));
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const tiles: { href: string; label: string; sub: string; dot?: boolean; testId?: string }[] = [
    { href: "/me/reservations", label: "내 예약", sub: `${upcoming.length}건 예정`, testId: "my-reservations-link" },
    { href: "/me/favorites", label: "저장한 상품", sub: "", testId: "my-favorites-link" },
    { href: "/me/plans", label: "내 행사 구성", sub: "" },
    { href: "/me/notifications", label: "알림", sub: unread ? `새 알림 ${unread}` : "새 알림 없음", dot: Boolean(unread) },
    seller
      ? { href: "/provider", label: "메이트 센터", sub: "예약·일정·상품 관리" }
      : { href: "/join", label: "입점 안내 보기", sub: "" },
    { href: "/me/support", label: "내 문의", sub: "" },
    { href: "/help", label: "고객센터", sub: "" },
    ...(member.roles.includes("admin") ? [{ href: "/admin", label: "관리자", sub: "운영 화면" }] : []),
  ];

  return (
    <div className="flex flex-col gap-9">
      <section className="relative">
        <h1 className="relative text-[27px]!">안녕하세요,<br /><span className="break-all" data-testid="me-nickname">{profile?.nickname}</span><span className="font-normal">님</span></h1>
        <p className="relative mt-2 text-[13px] text-muted-foreground">{member.roles.map((r) => ROLE_LABEL[r]).join(" · ")}{joined && ` · 가입 ${joinedLabel(joined)}`}</p>
        {member.email && <p className="relative truncate text-[13px] text-muted-foreground" data-testid="me-email">로그인 이메일 · {member.email}</p>}
        <Link href="/me/reservations" className="card relative mt-7 flex h-[156px] overflow-hidden border-y border-border" data-testid="me-upcoming">
          <span className="relative z-10 flex flex-1 flex-col py-5"><span className="flex items-center gap-1 text-[16px] font-medium!">예정된 예약<Go /></span><span className="serif mt-1 text-[30px]">{upcoming.length}<span className="ml-0.5 text-[16px]">건</span></span></span>
          <span className="relative w-[56%]"><Image src={mood("florals")} alt="" fill sizes="300px" className="object-cover" /></span>
        </Link>
      </section>
      {member.status !== "active" && (
        <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      <section>
        <SectionHead title="다가오는 일정" href={upcoming.length > 0 ? "/me/reservations" : undefined} more="예약 전체 보기" />
        {upcoming.length === 0 ? (
          <div className="mt-3"><p className="text-[15px] text-muted-foreground">아직 예약이 없어요.</p><Link href="/providers" className="btn mt-3">메이트 둘러보기</Link></div>
        ) : (
          <ul className="mt-2 flex flex-col">
            {upcoming.slice(0, 3).map((r) => {
              const left = Math.round((Date.parse(`${r.event_day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
              return (
                <li key={r.id}>
                  <Link href={`/me/reservations#r-${r.id}`} className="row gap-4! border-t border-border py-4">
                    <DayMark day={r.event_day} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[13px] text-muted-foreground">{left === 0 ? "오늘" : `${left}일 남음`} · {RESERVATION_STATUS_LABEL[r.status]}</span>
                      <span className="mt-0.5 block text-[16px] leading-snug font-semibold tracking-[-0.03em] break-keep">{r.product_title}</span>
                      <span className="mt-0.5 block text-[14px] text-muted-foreground">{r.provider_name}{payments.get(r.id)?.amount != null ? ` · ${formatPrice(payments.get(r.id)!.amount!)}` : ""}</span>
                    </span>
                    <Go />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <nav aria-label="내 메뉴" className="border-b border-border">
        {tiles.map(({ href, label, sub, dot, testId }) => (
          <Link key={href} href={href} className="row border-t border-border" data-testid={testId}>
            <span className="flex-1 font-medium">{label}</span><span className={dot ? "w5 text-[14px]" : "text-[14px] text-muted-foreground"}>{sub}</span><Go />
          </Link>
        ))}
      </nav>

      {/* 6. 내 정보 (눌러서 펼치기) */}
      <section id="my-info" className="scroll-mt-20">
        <h2>내 정보</h2>
        <div className="mt-3 border-b border-border">
          <details className="border-t border-border">
            <summary className="row">
              공개 프로필 고치기 (닉네임, 소개)
              <Go />
            </summary>
            <div className="pb-4">
              <ProfileForm nickname={profile?.nickname ?? ""} bio={profile?.bio ?? null} />
            </div>
          </details>
          <details className="border-t border-border">
            <summary className="row">
              비공개 정보 고치기 (휴대폰, 출생 연도)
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
    </div>
  );
}

export default async function Page() {
  const member = await requireMember("/me");
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-xl flex-1 overflow-x-clip px-5 pt-5 pb-28">
        <MyPage member={member} />
      </main>
    </Blue>
  );
}
