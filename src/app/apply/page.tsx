import type { Metadata } from "next";

import { Blue } from "@/components/layout/blue";
import { brand } from "@/config/brand";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

import { ApplyForm } from "./apply-form";

export const metadata: Metadata = {
  title: "메이트 지원",
  description: "아직 구체적인 프로그램이 없어도 괜찮습니다. 3분이면 지원할 수 있어요.",
};

export default function CreatorApplyPage() {
  return (
    <Blue>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-10 pb-24 sm:px-8 sm:pt-16" data-testid="creator-apply">
        <p className="cap-kr text-[13px] font-semibold text-brand">— 메이트 지원</p>
        <h1 className="font-display mt-3 text-[34px] leading-[1.25] font-light break-keep sm:text-[48px]">당신의 가능성을 발견합니다.</h1>
        <p className="mt-6 leading-relaxed text-muted-foreground">
          {brand.name}는 자신만의 경험과 관점을 가진 사람을 찾습니다.
          <br />
          <br />
          아직 구체적인 프로그램이 없어도 괜찮습니다. 당신이 가진 가능성을 함께 발견해 보세요.
        </p>
        <ul className="mt-6 flex flex-wrap gap-2" aria-label="메이트 혜택" data-testid="mate-benefits">
          {["프로필 촬영", "공동 기획", "브랜딩", "입장료 없음", "처음 3번 수수료 없음"].map((b) => (
            <li key={b} className="rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
              {b}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-foreground">작성은 3분이면 끝나요.</p>
        <div className="mt-12">
          <ApplyForm />
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
