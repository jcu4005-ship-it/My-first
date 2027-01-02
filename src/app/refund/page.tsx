import type { Metadata } from "next";

import { AppBar } from "@/components/layout/app-bar";
import { DraftNote, LegalMeta, LegalSection, ReviewNote } from "@/components/layout/legal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";

export const metadata: Metadata = {
  title: "취소·환불 정책",
  description: "웨딩·행사 예약의 취소와 환불 기준을 안내합니다.",
};

/** 웨딩·행사 예약 취소·환불 안내(초안). 결제·환불은 아직 구현 전이라 기준은 메이트가 상품마다 정한 정책을 따른다. */
export default function RefundPolicyPage() {
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-16" data-testid="refund-policy">
        <AppBar back="/help" title="취소·환불 정책" />
        <LegalMeta doc="refund" />
        <DraftNote testId="refund-draft-note" />
        <p className="mt-6 leading-relaxed">
          {brand.name}는 웨딩·행사 메이트와 고객을 이어 주는 중개 플랫폼입니다. 취소와 환불 기준은 메이트가 상품마다 정해 상품 화면의 &lsquo;취소·변경 정책&rsquo;에 적어 두고, 예약이 확정되면 그 기준이 적용됩니다.
        </p>

        <LegalSection no={1} title="고객이 취소하거나 날짜를 바꿀 때">
          <p>메이트가 수락하기 전에는 언제든 요청을 취소할 수 있습니다. 메이트가 등록한 가격과 다른 금액을 보냈을 때 동의하지 않으면 예약은 진행되지 않습니다.</p>
          <p>확정된 예약은 내 예약 → 예약 관리에서 취소 정책과 예상 환불액을 확인한 뒤 바로 취소할 수 있습니다. 취소하면 되돌릴 수 없고, 그 날짜는 다시 예약을 받을 수 있게 열립니다.</p>
          <p>날짜 변경은 메이트가 승인해야 바뀝니다. 승인 전에는 지금 예약이 그대로 유지됩니다.</p>
          <ReviewNote doc="refund">메이트가 정한 취소·환불 기준이 전자상거래법, 소비자분쟁해결기준(결혼준비대행업 등)과 충돌하지 않는지 확인합니다. 플랫폼이 환불 비율을 직접 정할지는 결제 도입 때 결정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={2} title="메이트 사정으로 취소될 때">
          <p>메이트가 예약을 취소하면 사유와 함께 알림으로 알려 드립니다. 고객이 따로 취소 신청을 하지 않아도 됩니다.</p>
        </LegalSection>

        <LegalSection no={3} title="결제와 환불">
          <p>지금은 플랫폼 안에서 결제가 이뤄지지 않습니다. 최종 금액은 예약이 확정되기 전에 정해집니다. 등록한 가격과 다르면 고객이 동의해야 확정됩니다. 결제 기능이 도입되면 이 정책에 결제수단별 환불 방법과 기간을 추가합니다.</p>
          <ReviewNote doc="refund">결제대행사(PG) 계약, 환불 소요 기간, 부분 환불 시 수수료 처리는 결제 도입 전에 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={4} title="플랫폼 밖 거래 주의">
          <p>
            메이트가 플랫폼 밖 계좌 송금을 서두르거나 개인 연락처로만 진행하자고 하면 응하지 마시고{" "}
            고객센터로 알려 주세요. 플랫폼 밖에서 낸 돈은 환불을 도와드리기 어렵습니다.
          </p>
        </LegalSection>

        <LegalSection no={5} title="문의">
          <p>
            정책과 다르게 처리됐거나 불가피한 사정(질병·사고 등)이 있다면 1:1 문의로 알려 주세요. 운영팀이 메이트와 함께 확인합니다.
          </p>
        </LegalSection>
      </main>
      <SiteFooter />
    </>
  );
}
