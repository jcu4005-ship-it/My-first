import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, CalendarX2, ShieldCheck, Store, UserRound, type LucideIcon } from "lucide-react";

import { Section, SectionTitle } from "@/components/layout/page-parts";
import { PhotoTop } from "@/components/layout/photo-top";
import { SiteFooter } from "@/components/site-footer";
import { Go } from "@/components/ui/go";

export const metadata: Metadata = { title: "고객센터", description: "자주 묻는 질문과 1:1 문의" };

/*
 * 자주 묻는 질문 — 지금 실제로 동작하는 내용만 적는다. 정해지지 않은 것(답변 시간 약속, 정식 결제 환불 기준)은 약속하지 않는다.
 */
const FAQ: { group: string; icon: LucideIcon; items: { q: string; a: string; to?: [href: string, label: string] }[] }[] = [
  {
    group: "예약",
    icon: CalendarCheck,
    items: [
      { q: "예약 요청을 보내면 바로 확정되나요?", a: "아닙니다. 메이트가 날짜와 조건을 확인하고 수락하면 확정됩니다. 등록한 가격과 다른 금액이면 내가 동의해야 확정됩니다. 기한 안에 답이 없으면 요청을 마감하고 알려 드립니다. 수락 전에는 내 예약에서 직접 취소할 수 있습니다.", to: ["/me/reservations", "내 예약 보기"] },
      { q: "결제는 어떻게 하나요?", a: "지금은 플랫폼 안에서 결제하지 않습니다. 최종 금액은 확정되기 전에 정해지고, 확정된 뒤 서로 연락처를 주고받습니다." },
      { q: "로그인 없이 볼 수 있나요?", a: "메이트와 상품은 로그인 없이 둘러볼 수 있습니다. 예약 요청과 후기는 가입한 뒤에 할 수 있습니다." },
    ],
  },
  {
    group: "취소·변경",
    icon: CalendarX2,
    items: [
      { q: "예약을 취소하거나 날짜를 바꾸고 싶습니다.", a: "내 예약의 '예약 관리'에서 할 수 있습니다. 취소는 정책과 예상 환불액을 확인한 뒤 바로 되고, 날짜 변경은 메이트가 승인해야 바뀝니다.", to: ["/me/reservations", "내 예약 보기"] },
      { q: "메이트가 예약을 취소하면요?", a: "사유와 함께 알림으로 알려 드립니다. 따로 신청하지 않아도 됩니다." },
    ],
  },
  {
    group: "계정",
    icon: UserRound,
    items: [
      { q: "비밀번호를 잊어버렸습니다.", a: "비밀번호 재설정에서 가입한 이메일로 재설정 링크를 받을 수 있습니다.", to: ["/forgot-password", "비밀번호 다시 정하기"] },
      { q: "탈퇴하면 내 정보는 어떻게 되나요?", a: "마이페이지 맨 아래 '회원 탈퇴하기'에서 탈퇴할 수 있습니다. 확정된 예약이 남은 메이트는 남은 예약을 정리한 뒤(늦어도 14일) 탈퇴가 끝납니다. 지우는 정보와 법에 따라 보관하는 정보는 개인정보 처리방침에 적혀 있습니다.", to: ["/privacy", "개인정보 처리방침 보기"] },
    ],
  },
  {
    group: "메이트",
    icon: Store,
    items: [
      { q: "메이트로 입점하고 싶습니다.", a: "입점 신청에서 사업자 정보와 포트폴리오를 보내 주세요. 운영팀이 사업자등록 정보를 확인한 뒤 결과를 알려 드립니다.", to: ["/join", "입점 안내 보기"] },
    ],
  },
  {
    group: "신고·안전",
    icon: ShieldCheck,
    items: [
      { q: "불편하거나 위험한 일이 있었습니다.", a: "1:1 문의에서 '신고·안전'을 골라 알려 주세요. 신고 내용은 운영팀만 볼 수 있고, 신고한 사람은 상대에게 알려지지 않습니다.", to: ["/help/contact", "1:1 문의하기"] },
    ],
  },
];

export default function HelpPage() {
  return (
    <>
            <main className="flex-1" data-testid="help">
        <PhotoTop photo="arch" at="100% 40%" title="고객센터" sub="무엇이 궁금하세요?" />
        <Section className="max-w-3xl">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/help/contact" className="btn btn-1 sm:flex-1" data-testid="help-contact">1:1 문의하기</Link>
            <Link href="/me/support" className="btn min-h-[52px]! sm:flex-1">내 문의 내역 보기</Link>
          </div>
        </Section>

        <Section className="max-w-3xl" aria-labelledby="faq-title">
          <SectionTitle id="faq-title">자주 묻는 질문</SectionTitle>
          <div className="flex flex-col gap-6">
            {FAQ.map((g) => (
              <div key={g.group}>
                <h3 className="mb-2 flex items-center gap-2.5 text-[18px] font-semibold"><g.icon aria-hidden className="size-6" strokeWidth={1.3} />{g.group}</h3>
                <div className="divide-y border-y">
                  {g.items.map((it) => (
                    <details key={it.q} data-testid="faq-item">
                      <summary className="row py-2 text-[16px]">
                        {it.q}
                        <Go />
                      </summary>
                      <div className="pb-5"><p className="text-[16px] leading-relaxed text-muted-foreground">{it.a}</p>{it.to && <Link href={it.to[0]} className="btn mt-3">{it.to[1]}</Link>}</div>
                    </details>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 px-1 text-sm text-muted-foreground">
            찾는 답이 없으면 화면 위의 1:1 문의하기로 남겨 주시면 운영팀이 확인한 뒤 답변하고, 답변이 오면 알림으로 알려 드립니다.
          </p>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
