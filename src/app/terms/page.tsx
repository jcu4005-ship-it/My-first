import type { Metadata } from "next";
import Link from "next/link";

import { AppBar } from "@/components/layout/app-bar";
import { BusinessInfoBlock } from "@/components/legal/business-info";
import { DraftNote, LegalMeta, LegalSection, ReviewNote } from "@/components/layout/legal";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";
import { TERMS_CHANGE_NOTICE_DAYS } from "@/config/legal";

export const metadata: Metadata = {
  title: "이용약관",
  description: `${brand.name} 서비스 이용약관 (초안)`,
};

/**
 * 이용약관 (초안) — 지금 서비스가 실제로 하는 일만 적음. 정식 오픈 전 법률 검토로 확정.
 *  - 플랫폼의 법적 지위·책임 범위·결제/정산 구조는 단정하지 않고 <ReviewNote>로 확인 항목을 표시 (초안인 동안만 보임)
 *  - 사업자 정보는 src/config/business.ts 에서 읽음 (직접 입력 전에는 "입력 필요"로 표시)
 *  - 개정일·시행일·버전·이력은 src/config/legal.ts 에서 관리
 */
export default function TermsPage() {
  const n = brand.name;
  return (
    <>
      <SiteHeader pcOnly />
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pb-16" data-testid="terms">
        <AppBar back="/help" title="이용약관" />
        <LegalMeta doc="terms" />
        <DraftNote testId="terms-draft-note" />

        <LegalSection no={1} title="목적">
          <p>이 약관은 {n}(이하 &quot;플랫폼&quot;)이 제공하는, 웨딩·기업행사·이벤트 메이트와 고객을 연결하는 중개 서비스의 이용 조건과 절차를 정해요.</p>
        </LegalSection>

        <LegalSection no={2} title="용어">
          <p><b>회원</b>: 이 약관에 동의하고 가입한 사람. <b>메이트</b>: 운영팀의 사업자 확인을 거쳐 입점한 웨딩·행사 사업자. <b>고객</b>: 상품을 보고 예약을 요청하는 회원. <b>상품</b>: 메이트가 등록하고 운영팀이 검수해 공개한 서비스(촬영·장소·꽃·케이터링 등).</p>
        </LegalSection>

        <LegalSection no={3} title="서비스의 성격과 플랫폼의 역할">
          <p>플랫폼은 메이트와 고객을 연결하고, 상품 소개·예약 요청·일정 확인·후기·고객센터를 제공해요. 상품의 내용과 진행은 메이트가 책임지고, 계약의 당사자는 고객과 메이트예요. 플랫폼은 공개 전 사업자 확인·검수와 문제 발생 시 조정을 해요.</p>
          <ReviewNote doc="terms">플랫폼의 법적 지위(통신판매중개 해당 여부 등)와 책임 범위는 아직 확정하지 않았어요. 실제 운영 방식과 결제·정산 구조를 확인한 뒤 전문가 검토로 표현을 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={4} title="약관의 효력과 개정" id="amend">
          <p>이 약관은 서비스 화면에 게시해 알리고, 회원이 동의하면 효력이 생겨요. 각 약관 문서에는 <b>개정일, 시행일, 버전</b>을 적고, 이전 버전은 문서 위쪽에서 볼 수 있어요.</p>
          <p>약관을 바꿀 때는 시행일 {TERMS_CHANGE_NOTICE_DAYS}일 전부터 사이트에 알리고, 회원에게 중요한 내용이 달라지면 알림으로도 알려 드려요. 시행일 이후에도 서비스를 계속 이용하면 바뀐 약관에 동의한 것으로 봐요. 동의하지 않으면 탈퇴할 수 있어요.</p>
          <ReviewNote doc="terms">회원에게 불리한 변경의 공지 기간(더 길게 알려야 하는지), 계속 이용 시 동의 간주 조항의 유효 범위, 재동의 절차는 법률 검토로 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={5} title="회원가입과 탈퇴">
          <p>만 14세 이상이면 가입할 수 있어요. 가입할 때 이용약관과 개인정보 수집·이용에 동의해야 해요. 이벤트·혜택 정보 수신은 선택이에요. 회원은 언제든 마이페이지에서 탈퇴할 수 있고, 탈퇴하면 진행 중인 예약 요청은 정리돼요. 확정된 예약이 남은 메이트는 새 예약이 바로 막히고, 남은 예약을 정리한 뒤(늦어도 14일) 탈퇴가 끝나요. 취소·환불은 <Link href="/refund" className="py-3 font-medium text-[#241a20] underline underline-offset-4">취소·환불 정책</Link>을 따라요.</p>
          <p>다른 사람의 정보를 쓰거나, 아래 금지 행위를 하면 이용을 제한할 수 있어요.</p>
          <ReviewNote doc="terms">만 14세 미만 가입을 막는 방식(현재는 &quot;만 14세 이상입니다&quot; 체크)이 충분한지 확인이 필요해요.</ReviewNote>
        </LegalSection>

        <LegalSection no={6} title="예약과 결제">
          <p>예약은 상품 페이지에서 날짜를 골라 요청해요. 메이트가 날짜와 조건을 확인하고 등록한 가격으로 수락하면 예약이 확정돼요. 메이트가 다른 금액을 보내면 고객이 그 금액에 동의해야 확정돼요. 확정된 뒤에만 서로의 연락처가 안내돼요.</p>
          <p>지금은 플랫폼 안에서 결제하지 않아요. 최종 금액은 예약이 확정되기 전에 정하고, 확정된 뒤에는 메이트가 금액을 바꿀 수 없어요. 메이트가 견적에 없는 금액을 요구하거나 개인 계좌로 서둘러 송금하라고 하면 응하지 말고 고객센터에 알려 주세요.</p>
          <ReviewNote doc="terms">결제대행사(PG) 계약과 정산(지급대행 여부) 구조가 정해지면 결제 주체, 결제 정보 처리, 구매 안전 서비스에 관한 문구를 확정합니다. 지금은 테스트 결제만 운영 중이라 실제 청구가 없어요.</ReviewNote>
        </LegalSection>

        <LegalSection no={7} title="취소와 환불">
          <p>취소·환불은 <Link href="/refund" className="py-3 font-medium text-[#241a20] underline underline-offset-4">취소·환불 정책</Link>을 따르고, <b>고객이 취소할 때</b>와 <b>메이트 사정으로 취소될 때</b>를 구분해요.</p>
          <ul className="flex list-disc flex-col gap-1.5 pl-5">
            <li><b>고객 취소</b>: 수락 전에는 언제든 취소할 수 있고, 확정된 뒤에도 취소 정책과 예상 환불액을 확인하고 바로 취소할 수 있어요. 환불은 상품에 적힌 취소·변경 정책을 따라요.</li>
            <li><b>메이트 사정으로 취소</b>: 사유와 함께 알림으로 안내하고, 이미 받은 금액이 있으면 전액 돌려줘야 해요.</li>
          </ul>
        </LegalSection>

        <LegalSection no={8} title="메이트의 약속과 수수료">
          <p>메이트는 상품 페이지에 적은 내용(서비스 범위·가격·취소 정책)을 지키고, 고객의 개인정보를 보호해요.</p>
          <p>플랫폼 수수료와 정산 방식은 결제 기능이 도입될 때 메이트와의 계약에 따라 정하고, 도입 전에 미리 알려요.</p>
          <ReviewNote doc="terms">정산 대금의 보관·지급 구조(PG 지급대행 이용 여부)와 메이트에게 지급할 때의 세금 처리는 PG 계약과 세무 확인 후 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={9} title="후기와 게시물">
          <p>후기는 실제로 서비스를 이용한 고객만 쓸 수 있어요. 욕설·개인정보·광고·사실이 아닌 내용은 운영팀이 가릴 수 있고, 그 기록은 남아요.</p>
        </LegalSection>

        <LegalSection no={10} title="금지 행위">
          <p>다른 회원의 개인정보 수집·유출, 플랫폼 밖 거래 유도, 허위 정보로 상품 등록·예약, 다른 회원에 대한 괴롭힘·차별, 서비스 운영 방해를 금지해요.</p>
        </LegalSection>

        <LegalSection no={11} title="책임의 범위">
          <p>행사·서비스 진행 중 고객과 메이트 사이에 생긴 손해에 대한 책임의 범위는 아래 검토 후 확정해요. 분쟁이 생기면 고객센터를 통해 해결을 돕고, 필요하면 해당 회원의 이용을 제한해요.</p>
          <ReviewNote doc="terms">플랫폼의 면책·책임 제한 문구는 법적 지위에 따라 달라져요. 현재 초안은 책임을 단정하지 않았고, 확정 전까지 임의로 면책을 적지 않았어요.</ReviewNote>
        </LegalSection>

        <LegalSection no={12} title="분쟁 해결">
          <p>분쟁은 먼저 고객센터에서 협의해요. 해결되지 않으면 관련 법령에 따라요.</p>
          <ReviewNote doc="terms">관할 법원, 소비자 분쟁 해결 기준과 분쟁 조정 기관 안내 문구는 법률 검토로 확정합니다.</ReviewNote>
        </LegalSection>

        <LegalSection no={13} title="사업자 정보">
          <BusinessInfoBlock />
          <p className="mt-1 text-[14px] text-muted-foreground">
            개인정보 처리 내용은 <Link href="/privacy" className="py-3 font-medium text-[#241a20] underline underline-offset-4">개인정보 처리방침</Link>에서 확인할 수 있어요.
          </p>
        </LegalSection>
      </main>
      <SiteFooter />
    </>
  );
}
