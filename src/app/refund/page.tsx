import type { Metadata } from "next";
import Link from "next/link";

import { DraftNote, LegalMeta, LegalSection, ReviewNote } from "@/components/layout/legal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";

export const metadata: Metadata = {
  title: "취소·환불 정책",
  description: "웨딩·행사 예약의 취소와 환불 기준을 안내합니다.",
};

/** 웨딩·행사 예약 취소·환불 안내(초안). 결제·환불은 아직 구현 전이라 기준은 전문가가 상품마다 정한 정책을 따른다. */
export default function RefundPolicyPage() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-8 sm:py-16" data-testid="refund-policy">
        <p className="cap text-[12px] font-semibold text-brand">Refund Policy</p>
        <h1 className="font-display mt-3 text-[32px] font-light sm:text-[40px]">취소·환불 정책</h1>
        <LegalMeta doc="refund" />
        <DraftNote testId="refund-draft-note" />
        <p className="mt-6 leading-relaxed">
          {brand.name}은 웨딩·행사 전문가와 고객을 이어 주는 중개 플랫폼이에요. 취소와 환불 기준은 전문가가 상품마다 정해 상품 화면의 &lsquo;취소·변경 정책&rsquo;에 적어 두고, 예약이 확정되면 그 기준이 적용돼요.
        </p>

        <LegalSection no={1} title="고객이 취소하거나 날짜를 바꿀 때">
          <p>예약 요청 단계에서는 결제가 없어서, 전문가가 수락하기 전에는 언제든 요청을 취소할 수 있어요.</p>
          <p>수락된 예약의 취소·날짜 변경은 마이페이지 → 내 예약에서 요청하면, 전문가가 확인한 뒤 승인해요. 취소가 승인되면 그 날짜는 다시 예약을 받을 수 있게 열려요.</p>
          <ReviewNote doc="refund">전문가가 정한 취소·환불 기준이 전자상거래법, 소비자분쟁해결기준(결혼준비대행업 등)과 충돌하지 않는지 확인합니다. 플랫폼이 환불 비율을 직접 정할지는 결제 도입 때 결정해요.</ReviewNote>
        </LegalSection>

        <LegalSection no={2} title="전문가 사정으로 취소될 때">
          <p>전문가가 예약을 취소하면 사유와 함께 알림으로 알려 드려요. 고객이 따로 취소 신청을 하지 않아도 돼요.</p>
        </LegalSection>

        <LegalSection no={3} title="결제와 환불">
          <p>지금은 플랫폼 안에서 결제가 이뤄지지 않아요. 최종 금액은 전문가와 합의하고, 결제 기능이 도입되면 이 정책에 결제수단별 환불 방법과 기간을 추가해요.</p>
          <ReviewNote doc="refund">결제대행사(PG) 계약, 환불 소요 기간, 부분 환불 시 수수료 처리는 결제 도입 전에 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={4} title="플랫폼 밖 거래 주의">
          <p>
            전문가가 플랫폼 밖 계좌 송금을 서두르거나 개인 연락처로만 진행하자고 하면 응하지 마시고{" "}
            <Link href="/help/contact" className="underline underline-offset-4">고객센터</Link>로 알려 주세요. 플랫폼 밖에서 낸 돈은 환불을 도와드리기 어려워요.
          </p>
        </LegalSection>

        <LegalSection no={5} title="문의">
          <p>
            정책과 다르게 처리됐거나 불가피한 사정(질병·사고 등)이 있다면 <Link href="/help/contact" className="underline underline-offset-4">1:1 문의</Link>로 알려 주세요. 운영팀이 전문가와 함께 확인해요.
          </p>
        </LegalSection>
      </main>
      <SiteFooter />
    </>
  );
}
