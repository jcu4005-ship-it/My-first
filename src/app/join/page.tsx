import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { CalendarCheck, FileText, Images, ShieldCheck } from "lucide-react";

import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { mood } from "@/config/mood";

export const metadata: Metadata = { title: "메이트 입점 안내", description: "사업자등록이 있는 행사 전문가라면 누구나 신청할 수 있습니다. 입점 비용은 없습니다." };

const STEPS = [
  [FileText, "신청", "사업자등록증과 작업을 볼 수 있는 링크를 준비해 주세요. 쓰다가 저장하고 이어서 쓸 수 있습니다."],
  [ShieldCheck, "확인", "운영팀이 사업자 정보와 경력을 확인하고 결과를 알려 드립니다."],
  [Images, "준비", "작업 사진과 상품을 올리고 예약 받을 날짜를 엽니다. 상품은 운영팀 확인 뒤에 공개됩니다."],
  [CalendarCheck, "예약", "고객의 요청을 보고 수락할지 직접 정합니다."],
] as const;
const GOOD = [
  ["bouquet", "50% 50%", "작업 사진이 먼저 보입니다", "고객이 메이트를 누르면 포트폴리오와 소개가 바로 열립니다."],
  ["vase", "50% 30%", "하루에 받을 만큼만", "하루 예약 수를 정해 두면 다 찬 날은 자동으로 마감됩니다."],
  ["aisle", "100% 85%", "예산에 맞는 고객", "고객이 예산과 날짜를 정하면 등록한 가격으로 조건에 맞는 메이트를 보여 줍니다."],
];
const FAQ = [
  ["비용이 있나요", "입점 비용은 없습니다. 판매 수수료와 정산 방식은 아직 정하지 않았습니다. 정해지면 적용하기 전에 안내합니다."],
  ["결제는 어떻게 되나요", "지금은 사이트에서 실제 결제를 받지 않습니다. 결제를 열기 전에 메이트에게 먼저 안내합니다."],
  ["사업자등록이 없으면", "지금은 사업자등록이 있는 개인사업자와 법인사업자만 신청할 수 있습니다."],
  ["어떤 분야를 받나요", "지금은 웨딩이 열려 있습니다. 기업 행사, 파티 등 다른 행사도 신청할 때 미리 골라 둘 수 있습니다."],
];

function Apply({ testId, main }: { testId?: string; main?: boolean }) {
  return <Link href="/provider/apply" className={`btn ${main ? "btn-1" : ""} min-h-[52px]! w-full lg:w-[320px]`} data-testid={testId}>입점 신청하기</Link>;
}

/** 로그인 없이 보는 메이트 입점 안내 */
export default function JoinPage() {
  return (
    <Blue>
      <main className="flex-1" data-testid="join-page">
        <div className="relative h-[62svh] max-h-[640px] min-h-[420px] overflow-hidden bg-[#1f1813] text-white" data-on-photo>
          <Image src={mood("florals")} alt="" fill priority sizes="100vw" className="object-cover object-[78%_60%]" />
          <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/90 via-[#1f1813]/35 to-[#1f1813]/60" />
          <SiteHeader overlay />
          <div className="absolute inset-x-0 bottom-0 mx-auto max-w-6xl px-6 pb-10">
            <h1 className="text-[32px]! leading-[1.45]! lg:text-[48px]!">행사를 만드는 분을<br />기다립니다</h1>
            <p className="mt-3 text-[16px] leading-[1.7]">사업자등록이 있다면 신청할 수 있습니다. 입점 비용은 없습니다.</p>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-6 pb-16">
          <div className="flex flex-col gap-2 pt-8 lg:flex-row"><Apply testId="join-apply" main /><Link href="/provider" className="btn min-h-[52px]! w-full lg:w-[320px]">메이트 센터로 가기</Link></div>
          <section className="mt-14 lg:grid lg:grid-cols-3 lg:gap-12" aria-label="메이트에게 좋은 점">
            {GOOD.map(([photo, at, t, d]) => <div key={t} className="pb-10"><div className="relative -mx-6 h-[230px] overflow-hidden lg:mx-0"><Image src={mood(photo)} alt="" fill sizes="(min-width: 1024px) 350px, 100vw" className="object-cover" style={{ objectPosition: at }} /></div><h2 className="mt-5 text-[20px]!">{t}</h2><p className="mt-2 text-[16px] leading-[1.8] break-keep text-muted-foreground">{d}</p></div>)}
          </section>
          <section className="mt-12" aria-label="입점 순서">
            <h2>입점 순서</h2>
            <ol className="mt-4 border-b lg:grid lg:grid-cols-4 lg:gap-8 lg:border-b-0">
              {STEPS.map(([Icon, t, d], i) => <li key={t} className="flex gap-5 border-t py-5 lg:block"><Icon aria-hidden className="size-10 shrink-0" strokeWidth={1.1} /><span><span className="block text-[18px] font-semibold lg:mt-3">{i + 1}. {t}</span><span className="mt-1 block text-[16px] leading-[1.75] break-keep text-muted-foreground">{d}</span></span></li>)}
            </ol>
          </section>
          <section className="mt-14 max-w-3xl" aria-label="자주 묻는 것">
            <h2>자주 묻는 것</h2>
            <dl className="mt-4 border-b">{FAQ.map(([q, a]) => <div key={q} className="border-t py-5"><dt className="text-[16px]">{q}</dt><dd className="mt-1.5 text-[16px] leading-[1.8] break-keep text-muted-foreground">{a}</dd></div>)}</dl>
          </section>
          <div className="mt-12"><Apply /></div>
        </div>
      </main>
      <SiteFooter />
    </Blue>
  );
}
