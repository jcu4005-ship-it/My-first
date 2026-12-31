import type { Metadata } from "next";
import Link from "next/link";
import { Bell, CalendarCheck, CircleHelp, Heart, Settings, SlidersHorizontal, Store, type LucideIcon } from "lucide-react";

import { signOutAction } from "@/app/(auth)/actions";
import { Blue } from "@/components/layout/blue";
import { EmptyPhoto } from "@/components/layout/empty-photo";
import { PhotoTop } from "@/components/layout/photo-top";
import { SectionHead } from "@/components/layout/section-head";
import { Thumb } from "@/components/media/thumb";
import { Go } from "@/components/ui/go";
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
    .filter((r) => (r.status === "requested" || r.status === "accepted") && r.event_day >= today)
    .sort((a, b) => a.event_day.localeCompare(b.event_day));
  const thumbs = await getProductThumbs(upcoming.slice(0, 3).map((r) => r.product_slug));
  const joined = profile?.created_at ? new Date(profile.created_at) : null;
  // 한국 시간 기준 "2026.11" (서버가 UTC여도 월 경계에서 어긋나지 않게)
  const joinedLabel = (d: Date) => {
    const parts = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "numeric" }).formatToParts(d);
    return `${parts.find((x) => x.type === "year")?.value}.${parts.find((x) => x.type === "month")?.value}`;
  };

  const tiles: { href: string; icon: LucideIcon; label: string; sub: string; dot?: boolean; testId?: string }[] = [
    { href: "/me/reservations", icon: CalendarCheck, label: "내 예약", sub: upcoming.length ? `${upcoming.length}건 예정` : "", testId: "my-reservations-link" },
    { href: "/me/favorites", icon: Heart, label: "저장한 상품", sub: "", testId: "my-favorites-link" },
    { href: "/me/plans", icon: SlidersHorizontal, label: "내 행사 구성", sub: "" },
    { href: "/me/notifications", icon: Bell, label: "알림", sub: unread ? `새 알림 ${unread}` : "", dot: Boolean(unread) },
    seller
      ? { href: "/provider", icon: Store, label: "메이트 센터", sub: "" }
      : { href: "/join", icon: Store, label: "입점 안내", sub: "" },
    { href: "/help", icon: CircleHelp, label: "고객센터", sub: "" },
    ...(member.roles.includes("admin") ? [{ href: "/admin", icon: Settings, label: "관리자", sub: "" }] : []),
  ];

  return (
    <>
    <PhotoTop photo="banquet" at="50% 46%" title={<><span data-testid="me-nickname">{profile?.nickname}</span>님</>} sub={<>
      <p>{member.roles.map((r) => ROLE_LABEL[r]).join(", ")}{joined && `, ${joinedLabel(joined)} 가입`}</p>
      {member.email && <p className="truncate" data-testid="me-email">{member.email}</p>}
    </>} />
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-9 overflow-x-clip px-5 pt-6 pb-16">
      {member.status !== "active" && (
        <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          이용이 제한된 계정입니다. 운영팀에 문의해 주세요.
        </p>
      )}

      <nav aria-label="내 메뉴" className="icon-menu">
        {tiles.map(({ href, icon: Icon, label, sub, dot, testId }) => (
          <Link key={href} href={href} data-testid={testId}><Icon aria-hidden className="size-8" strokeWidth={1.2} /><span>{label}</span>{sub && <span className={dot ? "m-badge" : "text-[14px] font-normal"} data-tone={dot ? "wait" : undefined}>{sub}</span>}</Link>
        ))}
      </nav>

      <section>
        <SectionHead title="다가오는 일정" href={upcoming.length > 0 ? "/me/reservations" : undefined} more="예약 전체 보기" />
        {upcoming.length === 0 ? (
          <EmptyPhoto photo="aisle" at="100% 85%" title="아직 예약이 없습니다"><Link href="/providers" className="btn btn-1 mt-4 w-full">메이트 찾기</Link></EmptyPhoto>
        ) : (
          <ul className="mt-2 flex flex-col">
            {upcoming.slice(0, 3).map((r) => {
              const left = Math.round((Date.parse(`${r.event_day}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
              return (
                <li key={r.id}>
                  <Link href={`/me/reservations#r-${r.id}`} className="row gap-4! border-t border-border py-4">
                    <Thumb {...thumbs.get(r.product_slug)} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] text-muted-foreground">{formatMonthDay(r.event_day)}, {left === 0 ? "오늘" : `${left}일 남음`} · {RESERVATION_STATUS_LABEL[r.status]}</span>
                      <span className="mt-0.5 block text-[16px] leading-snug font-semibold tracking-[-0.03em] break-keep">{r.product_title}</span>
                      <span className="mt-0.5 block text-[14px] text-muted-foreground">{r.provider_name}</span>
                      {payments.get(r.id)?.amount != null && <span className="block text-[16px]">{formatPrice(payments.get(r.id)!.amount!)}</span>}
                    </span>
                    <Go />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>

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
    </main>
    </>
  );
}

export default async function Page() {
  const member = await requireMember("/me");
  return (
    <Blue>
      <MyPage member={member} />
    </Blue>
  );
}
