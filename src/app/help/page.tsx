import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, MessageCircle, Ticket } from "lucide-react";

import { PageHero, Section, SectionTitle } from "@/components/layout/page-parts";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { brand } from "@/config/brand";

export const metadata: Metadata = { title: "고객센터", description: "자주 묻는 질문과 1:1 문의" };

/*
 * 자주 묻는 질문 — 지금 실제로 동작하는 내용만 적는다. 정해지지 않은 것(답변 시간 약속, 정식 결제 환불 기준)은 약속하지 않는다.
 */
const FAQ: { group: string; items: { q: string; a: React.ReactNode }[] }[] = [
  {
    group: "예약",
    items: [
      { q: "예약 요청을 보내면 바로 확정되나요?", a: <>아니에요. 전문가가 날짜와 조건을 확인하고 수락하면 확정돼요. 수락 전에는 <Link href="/me/reservations" className="underline underline-offset-4">내 예약</Link>에서 직접 취소할 수 있어요.</> },
      { q: "결제는 어떻게 하나요?", a: "지금은 플랫폼 안에서 결제하지 않아요. 최종 금액은 전문가와 합의하고, 수락된 뒤 서로 연락처를 주고받아요." },
      { q: "로그인 없이 볼 수 있나요?", a: "전문가와 상품은 로그인 없이 둘러볼 수 있어요. 예약 요청과 후기는 가입한 뒤에 할 수 있어요." },
    ],
  },
  {
    group: "취소·변경",
    items: [
      { q: "예약을 취소하거나 날짜를 바꾸고 싶어요.", a: <>수락된 예약은 <Link href="/me/reservations" className="underline underline-offset-4">내 예약</Link>에서 취소·날짜 변경을 요청하면 전문가가 확인해요. 상품마다 적힌 &lsquo;취소·변경 정책&rsquo;도 함께 확인해 주세요.</> },
      { q: "전문가가 예약을 취소하면요?", a: "사유와 함께 알림으로 알려 드려요. 따로 신청하지 않아도 돼요." },
    ],
  },
  {
    group: "계정",
    items: [
      { q: "비밀번호를 잊어버렸어요.", a: <><Link href="/forgot-password" className="underline underline-offset-4">비밀번호 재설정</Link>에서 가입한 이메일로 재설정 링크를 받을 수 있어요.</> },
      { q: "탈퇴하면 내 정보는 어떻게 되나요?", a: <>마이페이지 맨 아래 &lsquo;회원 탈퇴하기&rsquo;에서 탈퇴할 수 있어요. 지우는 정보와 법에 따라 보관하는 정보는 <Link href="/privacy" className="underline underline-offset-4">개인정보 처리방침</Link>에 적혀 있어요.</> },
    ],
  },
  {
    group: "전문가",
    items: [
      { q: "전문가로 입점하고 싶어요.", a: <><Link href="/provider/apply" className="underline underline-offset-4">입점 신청</Link>에서 사업자 정보와 포트폴리오를 보내 주세요. 운영팀이 사업자등록 정보를 확인한 뒤 결과를 알려 드려요.</> },
    ],
  },
  {
    group: "신고·안전",
    items: [
      { q: "불편하거나 위험한 일이 있었어요.", a: "1:1 문의에서 '신고·안전'을 골라 알려 주세요. 신고 내용은 운영팀만 볼 수 있고, 신고한 사람은 상대에게 알려지지 않아요." },
    ],
  },
];

export default function HelpPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="help">
        <PageHero title="고객센터" description={`${brand.name} 이용 중 궁금한 점을 찾아보고, 해결되지 않으면 1:1로 물어보세요.`}>
          <div className="mt-6 grid max-w-xl grid-cols-2 gap-2">
            <Link href="/help/contact" className="flex items-center gap-3 rounded-2xl bg-forest px-4 py-4 text-white hover:bg-forest/90" data-testid="help-contact">
              <MessageCircle aria-hidden className="size-5" strokeWidth={1.8} />
              <span className="text-sm font-bold">1:1 문의하기</span>
            </Link>
            <Link href="/me/support" className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-4 hover:border-forest/40">
              <Ticket aria-hidden className="size-5 text-forest" strokeWidth={1.8} />
              <span className="text-sm font-bold">내 문의 내역</span>
            </Link>
          </div>
        </PageHero>

        <Section className="max-w-3xl" aria-labelledby="faq-title">
          <SectionTitle id="faq-title">자주 묻는 질문</SectionTitle>
          <div className="flex flex-col gap-6">
            {FAQ.map((g) => (
              <div key={g.group}>
                <h3 className="mb-2 px-1 text-sm font-semibold text-muted-foreground">{g.group}</h3>
                <div className="divide-y divide-dashed divide-[#ddd3c2] rounded-[20px] bg-card px-4 shadow-[0_2px_0_rgb(35_51_42/0.08),0_14px_24px_-14px_rgb(35_51_42/0.4)]">
                  {g.items.map((it) => (
                    <details key={it.q} className="group py-1" data-testid="faq-item">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-[15px] font-medium">
                        {it.q}
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                      </summary>
                      <p className="pb-4 text-sm leading-relaxed text-muted-foreground">{it.a}</p>
                    </details>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 px-1 text-sm text-muted-foreground">
            찾는 답이 없나요? <Link href="/help/contact" className="font-semibold text-forest underline underline-offset-4">1:1 문의</Link>를 남겨 주시면 운영팀이 확인한 뒤 답변하고, 답변이 오면 알림으로 알려 드려요.
          </p>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
