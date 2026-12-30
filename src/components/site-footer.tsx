import Link from "next/link";

import { ComingSoonFooter } from "@/components/coming-soon/parts";
import { BusinessInfoBlock } from "@/components/legal/business-info";
import { brand, displayName } from "@/config/brand";
import { isComingSoon } from "@/lib/site-mode";

const LINKS = [
  { href: "/providers", label: "전문가 찾기" },
  { href: "/plan", label: "행사 맞춤 구성" },
  { href: "/products", label: "행사 상품" },
  { href: "/provider/apply", label: "전문가 입점" },
  { href: "/signup", label: "회원가입" },
  { href: "/help", label: "고객센터" },
];

/** 정책 문서: 약관·개인정보·환불은 어느 화면에서든 바닥글로 바로 갈 수 있어야 함 */
const POLICY_LINKS = [
  { href: "/terms", label: "이용약관" },
  { href: "/privacy", label: "개인정보 처리방침" },
  { href: "/refund", label: "취소·환불 정책" },
];

export function SiteFooter() {
  if (isComingSoon()) return <ComingSoonFooter />;
  return (
    <footer className="site-footer mt-24">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-14 sm:px-6 sm:py-20">
        <div className="flex flex-col gap-2">
          <p lang="en" className="font-serif-kr text-[clamp(32px,9.6vw,68px)] leading-[1.12] text-white">Life is more<br />interesting together</p>
          <p className="mt-5 text-lg font-bold text-forest">{displayName({ withPlaceholderMark: true })}</p>
          <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{brand.description}</p>
        </div>
        <nav aria-label="사이트 안내" className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="text-foreground/80 hover:text-foreground hover:underline hover:underline-offset-4">
              {l.label}
            </Link>
          ))}
        </nav>
        <nav aria-label="약관과 정책" className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold" data-testid="footer-policy-links">
          {POLICY_LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="hover:underline hover:underline-offset-4">
              {l.label}
            </Link>
          ))}
        </nav>
        <BusinessInfoBlock compact testId="footer-business-info" hideEmpty={["intermediaryNotice"]} />
        <p className="border-t border-border pt-5 text-[13px] leading-relaxed text-muted-foreground">
          {brand.name}은 웨딩·행사 전문가와 고객을 이어 주는 중개 플랫폼이며, 계약의 당사자는 고객과 전문가입니다.
        </p>
      </div>
    </footer>
  );
}
