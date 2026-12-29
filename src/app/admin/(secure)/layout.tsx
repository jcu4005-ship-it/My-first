import Link from "next/link";

import { LogoInline } from "@/components/brand/logo";
import { AdminNav, type AdminNavGroup } from "@/components/shell/admin-nav";
import { COUPONS_ENABLED } from "@/config/platform-policy";

import { signOutAction } from "@/app/(auth)/actions";

/** 업무별로 묶은 관리자 메뉴 (참가자·메이트 화면과 다른, 운영 전용 구조) */
const GROUPS: AdminNavGroup[] = [
  {
    title: "운영 현황",
    items: [
      { href: "/admin", label: "대시보드" },
      { href: "/admin/launch", label: "운영 설정" },
    ],
  },
  {
    title: "심사 · 검수",
    items: [
      { href: "/admin/meetups", label: "프로그램 심사" },
      { href: "/admin/creators", label: "메이트 지원" },
      { href: "/admin/hosts", label: "메이트 심사" },
      { href: "/admin/providers", label: "전문가 입점 심사" },
      { href: "/admin/products", label: "상품 심사" },
      { href: "/admin/reviews", label: "후기 관리" },
      { href: "/admin/product-reviews", label: "상품 후기" },
      { href: "/admin/reservations", label: "예약 조회" },
      { href: "/admin/disputes", label: "예약 분쟁" },
      { href: "/admin/contents", label: "콘텐츠" },
    ],
  },
  {
    title: "거래 · 정산",
    items: [
      { href: "/admin/bookings", label: "신청·결제 현황" },
      { href: "/admin/settlements", label: "정산" },
      { href: "/admin/payments", label: "결제 준비" },
      ...(COUPONS_ENABLED ? [{ href: "/admin/coupons", label: "쿠폰" }] : []),
    ],
  },
  {
    title: "사용자 · 지원",
    items: [
      { href: "/admin/members", label: "회원" },
      { href: "/admin/support", label: "문의함" },
    ],
  },
  { title: "기록", items: [{ href: "/admin/audit", label: "감사 기록" }] },
];

/**
 * 관리자 영역 공통 틀. 참가자용 머리글·하단 탭 대신 운영 전용 머리글과 업무별 메뉴를 씁니다.
 * 권한 확인(관리자 역할 + 2단계 인증)은 proxy.ts · 각 화면(requireAdmin) · 서버 처리 · DB에서 각각 수행합니다.
 */
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col" data-testid="admin-shell">
      <header className="border-b border-foreground bg-foreground text-background">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-8">
          <Link href="/admin" className="flex items-center gap-3" aria-label="관리자 홈">
            <LogoInline className="text-background" />
            <span className="cap rounded-full border border-background/60 px-2 py-0.5 text-[10.5px] tracking-[0.18em]">ADMIN</span>
          </Link>
          <nav aria-label="계정" className="flex items-center gap-4 text-sm whitespace-nowrap">
            <Link href="/host" className="hidden text-background/75 hover:text-background sm:inline">메이트 공간</Link>
            <Link href="/" className="text-background/75 hover:text-background" data-testid="admin-to-consumer">사이트 보기</Link>
            <form action={signOutAction}>
              <button type="submit" className="text-background/75 hover:text-background" data-testid="admin-signout">로그아웃</button>
            </form>
          </nav>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 sm:px-8 lg:flex-row lg:gap-8">
        <AdminNav groups={GROUPS} />
        <main className="min-w-0 flex-1 pt-4 pb-16 lg:pt-8">{children}</main>
      </div>
    </div>
  );
}
