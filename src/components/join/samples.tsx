import Image from "next/image";

import { mood } from "@/config/mood";

/* 입점 안내에 넣는 화면 그림 (L3). 메이트가 실제로 쓰게 될 화면의 모양만 그린 것이라 누를 수 없고, 이름과 금액에는 모두 "예시"라고 적는다 */
function Frame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="img" aria-label={`${label} 화면 예시`} data-testid="join-sample" className="relative -mx-6 h-[340px] overflow-hidden bg-[#f6e6ea] px-8 pt-8 lg:mx-0 lg:rounded-[20px]">
      <div aria-hidden className="mx-auto h-full max-w-[300px] overflow-hidden rounded-t-[22px] border border-b-0 border-[#d9cbc8] bg-white text-[14px] leading-[1.5]">{children}</div>
    </div>
  );
}
const Bar = ({ children }: { children: React.ReactNode }) => <p className="flex items-center justify-between px-4 pt-3.5 pb-2.5 text-[16px] font-semibold!">{children}<span className="rounded-full bg-[#f6e6ea] px-2.5 py-0.5 text-[14px] text-[#7a1f48]">예시</span></p>;

export function SampleProfile() {
  return (
    <Frame label="메이트 소개">
      <span className="relative block h-[150px]"><Image src={mood("aisle")} alt="" fill sizes="300px" className="object-cover object-[100%_70%]" /><span className="absolute top-3 left-3 rounded-full bg-white px-2.5 py-0.5 font-semibold!">예시</span></span>
      <span className="block px-4 pt-3"><b className="block text-[18px]">예시 사진작가</b><span className="block text-muted-foreground">서울, 경기</span></span>
      <span className="mt-3 block border-t border-[#ece2df] px-4 pt-2.5"><span className="block">본식 사진 촬영 (예시)</span><b className="block text-[16px]">900,000원부터 (예시)</b></span>
    </Frame>
  );
}

const DAYS = Array.from({ length: 21 }, (_, i) => i + 1), FULL = [6, 13, 20], OFF = [1, 8, 15];
export function SampleSchedule() {
  return (
    <Frame label="일정">
      <Bar>일정</Bar>
      <p className="mx-4 flex justify-between border-y border-[#ece2df] py-2"><span>하루에 받을 예약</span><b>1건</b></p>
      <ul className="grid grid-cols-7 gap-1 p-3 text-center">{DAYS.map((d) => <li key={d} className={FULL.includes(d) ? "rounded-lg bg-[var(--brand)] py-1 text-white" : OFF.includes(d) ? "rounded-lg bg-[#f1eeec] py-1 text-[#5a5752]" : "py-1"}>{d}<span className="block h-[18px] text-[12px] leading-[18px]">{FULL.includes(d) ? "마감" : OFF.includes(d) ? "휴무" : ""}</span></li>)}</ul>
    </Frame>
  );
}

export function SampleRequest() {
  return (
    <Frame label="예약 요청">
      <Bar>새 예약 요청</Bar>
      <dl className="mx-4 border-t border-[#ece2df] [&>div]:flex [&>div]:justify-between [&>div]:gap-3 [&>div]:border-b [&>div]:border-[#ece2df] [&>div]:py-2">
        <div><dt className="text-muted-foreground">고객</dt><dd>예시 고객</dd></div>
        <div><dt className="text-muted-foreground">날짜</dt><dd>5월 22일</dd></div>
        <div><dt className="text-muted-foreground">상품</dt><dd>본식 사진 촬영</dd></div>
        <div><dt className="text-muted-foreground">금액</dt><dd>900,000원 (예시)</dd></div>
      </dl>
      <span className="mt-4 grid grid-cols-2 gap-2 px-4 text-center text-[16px] font-semibold!"><span className="rounded-xl border border-[#b9b5ae] py-2.5">거절하기</span><span className="rounded-xl bg-[var(--brand)] py-2.5 text-white">수락하기</span></span>
    </Frame>
  );
}
