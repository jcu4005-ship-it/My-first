import { ProgramSlider, type ProgramSlide } from "@/components/home/program-slider";
import { seatLine } from "@/components/meetups/circle-card";
import { pillarInfo } from "@/config/pillars";
import { formatPrice, ticketDate } from "@/lib/format";
import { creatorPhoto, hostHref } from "@/lib/hosting/avatar";
import { kstDaysFromToday } from "@/lib/meetups/drops";
import type { HostDetail, MeetupCardData } from "@/lib/meetups/queries";

/*
 * 홈 첫 화면 (2026-12 개편): 브랜드 설명 문구 없이 "지금 열리는 프로그램"과 그 프로그램을 여는 크리에이터가 가장 먼저 보입니다.
 * 머리글의 로고(O 자리에 시그니처 의자)가 브랜드 표시를 맡고, 첫 화면에는 설명 글을 두지 않습니다.
 * 인물·프로그램은 실제 데이터만(사진이 있는 크리에이터의 가장 가까운 프로그램). 보여 줄 것이 없으면 아무것도 그리지 않고
 * 바로 아래 검색·"이번 주 열리는 자리"가 첫 화면이 됩니다.
 */
export function HomeStage({ meetups, people }: { meetups: MeetupCardData[]; people: HostDetail[] }) {
  // 슬라이드: 사진이 있는 크리에이터마다 그 사람의 가장 가까운 프로그램 (크리에이터 순서대로 돌아감)
  const slides: ProgramSlide[] = people.flatMap((h) => {
    const photo = creatorPhoto(h);
    const m = meetups.find((x) => x.host?.user_id === h.user_id);
    if (!photo || !m) return [];
    const s = m.nextSession;
    const d = ticketDate(s.starts_at);
    const line = seatLine(s);
    return [
      {
        href: `/meetups/${m.id}`,
        hostHref: hostHref(h),
        name: h.display_name,
        role: h.occupation || h.headline || pillarInfo(h.primary_pillar)?.ko || "",
        photo,
        title: m.title,
        when: `${d.md} ${d.wd} ${d.time}`,
        place: s.area,
        price: m.price > 0 ? formatPrice(m.price) : "무료",
        seats: line.text,
        closed: line.closed,
        sample: m.is_sample,
        dday: kstDaysFromToday(s.starts_at) <= 0 ? "D-DAY" : `D-${kstDaysFromToday(s.starts_at)}`,
      },
    ];
  });
  return (
    <section aria-label="지금 열리는 프로그램" className="mx-auto w-full max-w-6xl sm:px-6 sm:pt-6" data-testid="home-stage">
      <h1 className="sr-only">지금 열리는 프로그램</h1>
      <ProgramSlider slides={slides} />
    </section>
  );
}
