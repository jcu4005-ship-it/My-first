import Link from "next/link";

import { Blue } from "@/components/layout/blue";
import { Scene } from "@/components/media/scene";
import { SiteFooter } from "@/components/site-footer";
import { displayName } from "@/config/brand";

/** 로그인·가입 공통 틀: 큰 화면은 왼쪽 장면 + 오른쪽 흰 카드, 휴대폰은 위 장면 띠 + 카드 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <Blue>
      <main className="flex min-h-[640px] flex-1 flex-col lg:flex-row">
        <aside data-dark className="relative isolate flex flex-col justify-between overflow-hidden bg-[#3a2a22] px-6 py-8 text-white lg:w-[46%] lg:px-14 lg:py-14">
          <Scene seed="auth-side" className="-z-10 sc-dusk" figure={false} />
          <span aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/65 via-black/25 to-black/15" />
          <Link href="/" className="font-display text-[22px] font-medium tracking-[0.04em] text-white">{displayName()}</Link>
          <div className="mt-10 hidden lg:block">
            <p className="font-display text-[44px] leading-[1.3] font-light break-keep text-white">소중한 날을<br /><span className="gold-text">믿을 수 있는 전문가</span>와.</p>
            <p className="mt-4 max-w-sm text-[16px] leading-relaxed text-white/90">사업자 확인을 마친 사회자·축가·사진·영상·플래너를 한곳에서 만나요.</p>
          </div>
          <p className="mt-6 text-sm text-white/85 lg:mt-0">웨딩·행사 전문가를 한곳에서 만나는 예약 플랫폼</p>
        </aside>
        <div className="flex flex-1 items-start justify-center px-4 py-10 lg:items-center lg:py-16">
          <div className="w-full max-w-md rounded-[24px] bg-white/90 p-7 shadow-[0_30px_70px_-26px_rgba(40,25,10,.4)] sm:p-9">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
