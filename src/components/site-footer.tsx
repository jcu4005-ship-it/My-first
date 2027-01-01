import Link from "next/link";
import { Suspense } from "react";

import { ComingSoonFooter } from "@/components/coming-soon/parts";
import { BusinessInfoBlock } from "@/components/legal/business-info";
import { Go } from "@/components/ui/go";
import { brand, displayName } from "@/config/brand";
import { getCurrentMember } from "@/lib/auth/session";
import { isComingSoon } from "@/lib/site-mode";

const LINKS = [
  { href: "/providers", label: "메이트 찾기" },
  { href: "/plan", label: "예산으로 구성하기" },
  { href: "/join", label: "입점 안내 보기" },
  { href: "/help", label: "고객센터" },
];

/** 정책 문서: 약관·개인정보·환불은 어느 화면에서든 바닥글로 바로 갈 수 있어야 함 */
const POLICY_LINKS = [
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보 처리방침" },
  { href: "/refund", label: "취소·환불 정책" },
];

/** 회원가입은 로그인하지 않은 분에게만 보인다 */
async function SignUpLink() {
  return (await getCurrentMember().catch(() => null)) ? null : <span className="max-lg:hidden"><Link href="/signup" className="ulink">회원가입</Link></span>;
}

export function SiteFooter() {
  if (isComingSoon()) return <ComingSoonFooter />;
  return (
    <footer className="site-footer mt-12 lg:mt-24">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-5 py-8 sm:px-6 lg:gap-6 lg:py-20">
        <div className="hidden flex-col gap-2 lg:flex">
          <p className="text-lg font-bold text-forest">{displayName({ withPlaceholderMark: true })}</p>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{brand.description}</p>
        </div>
        <nav aria-label="사이트 안내" className="hidden border-b border-border lg:grid lg:grid-cols-4 lg:gap-x-6">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="row min-h-[50px]! border-t border-border text-[15px]">{l.label}<Go /></Link>)}
        </nav>
        <nav aria-label="약관과 정책" className="flex flex-wrap gap-x-5 text-[15px]" data-testid="footer-policy-links">
          {POLICY_LINKS.map((l) => <Link key={l.href} href={l.href} className="ulink">{l.label}</Link>)}
          <Suspense><SignUpLink /></Suspense>
        </nav>
        <details data-testid="footer-business">
          <summary className="btn">사업자 정보 보기</summary>
          <BusinessInfoBlock compact className="mt-4" testId="footer-business-info" hideEmpty={["intermediaryNotice"]} />
        </details>
        <p className="border-t border-border pt-5 text-[13px] leading-relaxed text-muted-foreground">
          {brand.name}는 웨딩·행사 메이트와 고객을 이어 주는 중개 플랫폼이며, 계약의 당사자는 고객과 메이트입니다.
        </p>
      </div>
    </footer>
  );
}
