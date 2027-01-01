import Image from "next/image";
import Link from "next/link";

import { LogoInline } from "@/components/brand/logo";
import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { displayName } from "@/config/brand";
import { mood } from "@/config/mood";

/** 로그인·가입 공통 틀: 큰 화면은 왼쪽 사진 + 오른쪽 입력, 휴대폰은 로고 + 입력만 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <Blue>
      <div className="relative h-[250px] shrink-0 overflow-hidden bg-[#1f1813] text-white lg:hidden">
        <Image src={mood("veil")} alt="" fill priority sizes="100vw" className="object-cover object-[50%_36%]" />
        <span aria-hidden className="photo-veil" />
        <Link href="/" className="relative flex h-16 w-fit items-center px-5 text-white" aria-label={`${displayName()} 홈`}><LogoInline /></Link>
        <p className="absolute inset-x-5 bottom-12 text-[20px] leading-[1.4] font-semibold! break-keep">특별한 날을 함께 만들 메이트,<br />한곳에서 만나 보세요</p>
      </div>
      <main className="flex flex-1 lg:min-h-[640px] flex-col lg:flex-row">
        <aside data-dark className="relative isolate hidden flex-col justify-between overflow-hidden bg-[#3a322b] px-6 pt-7 pb-8 text-white lg:flex lg:w-[46%] lg:px-14 lg:py-14">
          <Image src={mood("veil")} alt="" fill priority sizes="(min-width: 1024px) 46vw, 100vw" className="-z-10 object-cover object-[50%_38%]" />
          <span aria-hidden className="absolute inset-0 -z-10 bg-[#1f1813]/40" />
          <Link href="/" className="flex min-h-11 items-center self-start text-white" aria-label={`${displayName()} 홈`}><LogoInline /></Link>
          <div>
            <p className="text-[24px] leading-[1.5] break-keep lg:text-[38px]">웨딩·행사 메이트를 한곳에서 만나는 예약 플랫폼</p>
          </div>
        </aside>
        <div className="auth-panel flex flex-1 items-start justify-center lg:items-center lg:py-16">
          <div className="w-full px-5 pt-8 pb-8 sm:max-w-md">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
