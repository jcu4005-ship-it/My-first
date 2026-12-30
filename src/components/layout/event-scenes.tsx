"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { SceneStage, useScenes } from "@/components/layout/scene-stage";
import type { Scene } from "@/config/mood";
import { cn } from "@/lib/utils";

type EventRow = { slug: string; name: string; open: boolean; scene: Scene };

/** 첫 화면: 행사 이름을 누르면 그 행사 사진으로 바뀌고, 화살표를 누르면 그 행사로 들어간다 */
export function EventScenes({ first, events, title }: { first: Scene; events: EventRow[]; title: React.ReactNode }) {
  const scenes = useScenes(first);
  return (
    <section className="relative flex min-h-[calc(100svh-66px)] flex-col lg:min-h-svh" aria-label="행사 고르기" data-testid="home-events">
      <div className="absolute inset-0 overflow-hidden bg-[#3a322b] lg:top-16 lg:right-1/2">
        <SceneStage scenes={scenes} all={events.map((e) => e.scene)} />
        <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/85 via-[#1f1813]/60 via-50% to-transparent to-80% lg:hidden" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#1f1813]/70 to-transparent lg:hidden" />
      </div>
      <div className="relative mx-auto flex w-full max-w-6xl flex-1 flex-col justify-end px-6 pt-20 pb-5 text-white lg:justify-center lg:pt-24 lg:pb-14 lg:pl-[calc(50%+4rem)] lg:text-foreground">
        {title}
        {events.length > 0 ? (
          <ul className="mt-5 lg:mt-10">
            {events.map((e) => {
              const on = scenes.current === e.slug;
              return (
                <li key={e.slug} data-testid="home-event" data-slug={e.slug} data-status={e.open ? "open" : "coming_soon"} className="flex items-stretch border-t border-white/25 lg:border-border">
                  <button type="button" onClick={() => scenes.choose(e.slug, e.scene)} aria-pressed={on}
                    className={cn("flex min-h-[46px] min-w-0 flex-1 items-center justify-between gap-4 text-left text-[17px] transition-colors duration-500 lg:min-h-[60px] lg:text-[20px]", (on || (e.open && !scenes.current)) && "w5", on || (e.open && !scenes.current) ? "text-white lg:text-foreground" : "text-[#d6cfc5] lg:text-muted-foreground")}>
                    <span className="flex items-center gap-2">{on && <Check aria-hidden className="soft-in size-[18px] shrink-0" strokeWidth={2.2} />}{e.name}</span>{!e.open && <span className="text-[13px] font-normal">준비 중</span>}
                  </button>
                  {e.open && (
                    <Link href={`/events/${e.slug}`} aria-label={`${e.name} 들어가기`} className="group flex min-w-14 shrink-0 items-center justify-end gap-2 text-[14px]">
                      {on && <span className="soft-in">들어가기</span>}
                      <ArrowRight aria-hidden className="size-5 transition-transform duration-500 group-hover:translate-x-1" strokeWidth={1.4} />
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        ) : <p className="mt-6 text-[15px] leading-[1.7]">행사 목록을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.</p>}
      </div>
    </section>
  );
}
