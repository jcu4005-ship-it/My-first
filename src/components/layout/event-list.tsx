import Link from "next/link";

import { ScenePhoto } from "@/components/layout/scene-photo";
import { Go } from "@/components/ui/go";
import type { Scene } from "@/config/mood";

/** 첫 화면: 큰 사진 위의 행사 목록. 열린 행사는 줄 전체가 그 행사로 가고, 준비 중인 행사는 누를 수 없다 */
export function EventList({ scene, events, title }: { scene: Scene; events: { slug: string; name: string; open: boolean }[]; title: React.ReactNode }) {
  return (
    <section className="relative flex min-h-[calc(100svh-66px)] flex-col lg:min-h-svh" aria-label="행사 고르기" data-testid="home-events">
      <div className="absolute inset-0 overflow-hidden bg-[#3a322b] lg:top-16 lg:right-1/2">
        <ScenePhoto scene={scene} drift />
        <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/85 via-[#1f1813]/60 via-50% to-transparent to-80% lg:hidden" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#1f1813]/70 to-transparent lg:hidden" />
      </div>
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-6 pt-20 pb-5 text-white lg:justify-center lg:pt-24 lg:pb-14 lg:pl-[calc(50%+4rem)] lg:text-foreground">
        {title}
        {events.length > 0 ? (
          <ul className="mt-5 lg:mt-10">
            {events.map((e) => (
              <li key={e.slug} data-testid="home-event" data-slug={e.slug} data-status={e.open ? "open" : "coming_soon"} className="border-t border-white/25 lg:border-border">
                {e.open
                  ? <Link href={`/events/${e.slug}`} className="row text-[19px] font-semibold! text-white! active:bg-white/25! lg:text-[21px] lg:text-foreground! lg:active:bg-muted!">{e.name}<Go /></Link>
                  : <p className="flex min-h-[46px] items-center justify-between gap-4 text-[17px] text-[#c9c1b6] lg:min-h-[56px] lg:text-[20px] lg:text-muted-foreground">{e.name}<span className="text-[14px]">준비 중</span></p>}
              </li>
            ))}
          </ul>
        ) : <p className="mt-6 text-[15px] leading-[1.7]">행사 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>}
      </div>
    </section>
  );
}
