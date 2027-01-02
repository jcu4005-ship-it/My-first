import Image from "next/image";
import Link from "next/link";

import { LogoInline } from "@/components/brand/logo";
import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { displayName } from "@/config/brand";
import { mood } from "@/config/mood";

import { AuthPhoto } from "./auth-photo";

/** 로그인·가입 공통 틀. 사진은 로그인과 회원가입에만 두고, 나머지는 로고와 제목으로 시작한다 (J12) */
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <Blue>
      <header className="mx-auto w-full max-w-6xl px-5"><Link href="/" className="flex h-16 w-fit items-center" aria-label={`${displayName()} 홈`}><LogoInline /></Link></header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col lg:min-h-[640px] lg:flex-row lg:px-5 lg:pb-16">
        <AuthPhoto>
          <div data-dark className="relative mx-5 h-[180px] shrink-0 overflow-hidden rounded-[20px] bg-[#1f1813] text-white lg:mx-0 lg:h-auto lg:w-[46%]">
            <Image src={mood("veil")} alt="" fill priority sizes="(min-width: 1024px) 46vw, 100vw" className="object-cover object-[50%_36%]" />
            <span aria-hidden className="photo-veil" />
            <p className="absolute inset-x-5 bottom-5 text-[20px] leading-[1.4] font-semibold! break-keep lg:inset-x-10 lg:bottom-10 lg:text-[32px]">특별한 날을 함께 만들 메이트,<br />한곳에서 만나 보세요</p>
          </div>
        </AuthPhoto>
        <div className="flex flex-1 items-start justify-center lg:items-center">
          <div className="w-full px-5 pt-8 pb-8 sm:max-w-md">{children}</div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
