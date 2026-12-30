import Image from "next/image";
import Link from "next/link";

import { LogoInline } from "@/components/brand/logo";
import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { displayName } from "@/config/brand";
import { mood } from "@/config/mood";

/** 로그인·가입 공통 틀: 큰 화면은 왼쪽 사진 + 오른쪽 입력, 휴대폰은 위 사진 + 아래 둥근 판 */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <Blue>
      <main className="flex min-h-[640px] flex-1 flex-col lg:flex-row">
        <aside data-dark className="relative isolate flex min-h-[300px] flex-col justify-between overflow-hidden bg-[#1c1512] px-6 pt-7 pb-14 text-white lg:w-[46%] lg:px-14 lg:py-14">
          <Image src={mood("veil")} alt="" fill priority sizes="(min-width: 1024px) 46vw, 100vw" className="-z-10 object-cover object-[50%_38%]" />
          <span aria-hidden className="absolute inset-0 -z-10 bg-[#1c1512]/35" />
          <Link href="/" className="self-start text-white" aria-label={`${displayName()} 홈`}><LogoInline /></Link>
          <div>
            <p lang="en" className="en text-[44px] lg:text-[76px]">Discover<br />your own way.</p>
            <p className="mt-3 text-[15px] lg:text-[17px]">웨딩·행사 전문가를 한곳에서 만나는 예약 플랫폼</p>
          </div>
        </aside>
        <div className="flex flex-1 items-start justify-center lg:items-center lg:py-16">
          <div className="relative -mt-7 w-full rounded-t-[28px] bg-background px-6 pt-9 pb-10 sm:max-w-md lg:mt-0">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
