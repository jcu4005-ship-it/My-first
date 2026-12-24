import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { brand } from "@/config/brand";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { Card, PageHero, Section, SectionTitle } from "@/components/layout/page-parts";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "메이트 안내",
  description: "창립 메이트를 모집합니다. 첫 프로그램은 참가비 없이, 기획부터 프로필까지 함께 만듭니다.",
};

/*
 * 창립 메이트 안내 (2026-12 사업 방향 전환 1단계).
 * - 지금은 유료 결제를 받지 않고, 수수료·정산 숫자를 이 화면에 쓰지 않는다. (유료 운영이 정해지면 그때 안내)
 * - 첫 프로그램은 참가비 없이 운영한다. 입장료(지원 비용)도 없다.
 * - 아직 확정되지 않은 공간·메이트·후기는 실제인 것처럼 쓰지 않는다.
 */

const PRINCIPLES: { no: string; title: string; body: React.ReactNode }[] = [
  { no: "01", title: "지원 비용은 없습니다", body: "메이트가 되는 데 드는 비용은 없습니다. 돈을 낸다고 메이트가 되지도 않습니다. 선정 과정을 거쳐 함께합니다." },
  {
    no: "02",
    title: "첫 프로그램은 참가비 없이",
    body: `처음 여는 프로그램은 참가비 없이 운영해요. 지금은 유료 결제를 받지 않습니다. 이후 유료 운영이 정해지면 조건을 먼저 안내해 드려요.`,
  },
];

const STEPS = [
  { no: "01", title: "지원", body: "활동 이름과 연락처, 그리고 간단한 질문 3개에 답해 주세요. 3분이면 돼요." },
  { no: "02", title: "대화와 선정", body: "운영팀이 답을 읽고 연락드려요. 질문 몇 가지를 더 나누며 강점을 함께 찾아요. 선정되지 않으면 사유를 알려 드리고, 보완해 다시 지원할 수 있습니다." },
  { no: "03", title: "아이디어 구체화", body: "운영팀과 함께 당신만의 프로그램 아이디어를 구체화해요. 제목, 인원, 진행 순서, '참가자가 얻는 것'을 정해요." },
  { no: "04", title: "첫 프로그램 준비", body: "소개글과 프로필, 일정을 만들고 운영팀 검수를 거쳐 공개해요." },
  { no: "05", title: "실제 운영", body: "참가자가 신청하면 정원과 출석을 관리하고, 공지를 보내며 프로그램을 진행해요." },
  { no: "06", title: "활동 기록 쌓기", body: "운영한 프로그램과 실제 참석자의 후기가 메이트 페이지에 쌓여요. 후기가 아직 없으면 없는 대로 보여 드려요." },
  { no: "07", title: "반복 운영", body: "원하면 같은 프로그램을 다시 열거나 새 프로그램을 이어서 만들어요." },
];

const PROMISES = [
  `모든 신청은 ${brand.name} 프로그램 페이지에서 받습니다. 플랫폼 밖 거래는 받지 않습니다.`,
  "참가자의 연락처와 개인정보는 공개되지 않습니다. 상세 주소는 참가 확정 후 참가자에게만 안내됩니다.",
  "프로그램에 적은 '참가자가 얻는 것'은 참가자와의 약속입니다.",
  "대가를 받고 프로그램을 홍보할 때는 '광고' 또는 '유료 협찬' 표시를 해 주세요.",
  "메이트 사정으로 일정이 취소되면 참가자에게 바로 알리고, 참가비가 있었다면 전액 환불됩니다.",
];

const WE_DO = [
  { name: "발견", body: "몇 가지 질문으로 당신의 강점, 경험, 말투 속에서 당신만 만들 수 있는 이야기를 함께 찾아요." },
  { name: "기획", body: "찾은 이야기를 사람들이 모이고 싶은 프로그램으로 함께 기획해요. 제목, 인원, 진행 순서까지요." },
  { name: "브랜딩", body: "소개글과 프로필, 첫 모임의 분위기까지 당신의 말투로 다듬어 사람들에게 보여 드려요." },
];

const PERKS = [
  { name: "첫 프로그램 무료 운영", body: "처음 여는 프로그램은 참가비 없이 운영해요. 메이트에게 받는 비용도 없어요." },
  { name: "프로필 사진 촬영", body: "처음 승인받은 메이트에게 1회, 운영팀이 프로필 사진 촬영을 준비해 드려요. 비용은 받지 않아요." },
  { name: "프로그램 함께 기획", body: "원하시면 운영팀이 프로그램 기획과 소개를 함께 다듬어요. 공동기획·브랜딩을 돕고, 별도 비용은 없어요." },
  { name: "프로필·소개 페이지", body: "메이트 소개와 프로그램 소개 페이지를 운영팀이 함께 만들어요." },
  { name: "참가자 모집 도움", body: "프로그램이 공개되면 라운디 화면에서 소개하고, 지인에게 보낼 초대 문구도 함께 써요." },
  { name: "활동 이력과 포트폴리오", body: "운영한 프로그램, 실제 참석자의 후기, 저널 글이 한 곳에 모여 나의 활동 기록이 돼요." },
  { name: "공간 연결 상담", body: "사용 허가가 확인된 공간 중에서 협의해 연결해요. 모든 프로그램에 공간을 약속하지는 않아요." },
  { name: "분기별 메이트 모임", body: "분기에 한 번 메이트끼리 만나는 세미나와 파티를 열어요. 일정이 정해지면 초대해요." },
] as const;

export default function ForHostsPage() {
  return (
    <>
      <SiteHeader />
      <main className="flex-1" data-testid="for-hosts">
        <PageHero
          title={<>당신의 세계를,<br />사람들과 나누는 자리로.</>}
          description={<>창립 메이트를 모집해요. 전문가가 아니어도 괜찮아요. 지원 비용은 없고, 첫 프로그램은 참가비 없이 열어요. 소개와 첫 프로그램은 운영팀이 함께 다듬고, 모집과 운영은 {brand.name}이 도와요.</>}
        >
          <div className="mt-7 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/apply">
                메이트 지원하기
                <ArrowRight aria-hidden strokeWidth={1.8} />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="text-forest">
              <Link href="#policy">정책 먼저 보기</Link>
            </Button>
          </div>
        </PageHero>

        {/* 수익 원칙 */}
        <Section id="policy" className="scroll-mt-20" aria-labelledby="policy-title">
          <SectionTitle id="policy-title">처음에는 이렇게 시작해요</SectionTitle>
          <ol className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            {PRINCIPLES.map((p, i) => (
              <li key={p.no}>
                <Card className="h-full">
                  <span className="flex size-8 items-center justify-center rounded-full bg-forest text-sm font-bold text-white">{i + 1}</span>
                  <h3 className="mt-4 text-lg font-bold">{p.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                </Card>
              </li>
            ))}
          </ol>
          <p className="mt-4 rounded-xl bg-notice px-4 py-3 text-sm leading-relaxed text-notice-foreground" data-testid="free-first-note">
            참가자 신청은 {brand.name} 프로그램 페이지에서만 받아요. 지금은 유료 결제를 받지 않아서, 참가비가 있는 프로그램은 신청을 받을 수 없어요.
          </p>
        </Section>

        {/* 메이트 혜택 */}
        <Section aria-labelledby="perks-title">
          <SectionTitle id="perks-title">라운디 메이트 혜택</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-3 sm:gap-4" data-testid="host-perks">
            {PERKS.map((t) => (
              <li key={t.name} className="rounded-2xl border border-border/70 bg-card px-5 py-4">
                <span className="block font-display text-lg font-bold text-forest">{t.name}</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{t.body}</span>
              </li>
            ))}
          </ul>
        </Section>

        {/* 라운디가 함께하는 일 */}
        <Section aria-labelledby="types-title">
          <SectionTitle id="types-title">라운디가 함께하는 일</SectionTitle>
          <ul className="grid gap-3 sm:grid-cols-3 sm:gap-4" data-testid="we-do">
            {WE_DO.map((t) => (
              <li key={t.name} className="rounded-2xl bg-linen/70 px-5 py-4">
                <span className="block font-display text-lg font-bold text-forest">{t.name}</span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{t.body}</span>
              </li>
            ))}
          </ul>
        </Section>

        {/* 과정 */}
        <Section aria-labelledby="steps-title">
          <SectionTitle id="steps-title">지원부터 반복 운영까지</SectionTitle>
          <ol className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {STEPS.map((s, i) => (
              <li key={s.no} className="flex gap-4 rounded-2xl border border-border/70 bg-card p-4 sm:flex-col sm:gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-forest/10 text-sm font-bold text-forest">{i + 1}</span>
                <span>
                  <span className="block font-bold">{s.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">{s.body}</span>
                </span>
              </li>
            ))}
          </ol>
        </Section>

        {/* 약속 */}
        <Section aria-labelledby="promises-title">
          <SectionTitle id="promises-title">함께 지키는 것</SectionTitle>
          <Card>
            <ul className="flex flex-col gap-3.5">
              {PROMISES.map((p) => (
                <li key={p} className="flex gap-3 text-[15px] leading-relaxed">
                  <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-forest/10 text-forest">
                    <Check aria-hidden className="size-3.5" strokeWidth={2.2} />
                  </span>
                  {p}
                </li>
              ))}
            </ul>
          </Card>
        </Section>

        <Section>
          <div className="flex flex-col items-start gap-5 rounded-3xl bg-linen/70 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <p className="max-w-xl font-display text-xl leading-snug font-bold break-keep text-forest sm:text-2xl">
              당신만의 이야기가 있다면, 먼저 들려주세요.
            </p>
            <Button asChild size="lg">
              <Link href="/apply">메이트 지원하기</Link>
            </Button>
          </div>
        </Section>
      </main>
      <SiteFooter />
    </>
  );
}
