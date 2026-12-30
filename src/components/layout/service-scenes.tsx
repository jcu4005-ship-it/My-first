"use client";

import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";

import { SceneStage, useScenes } from "@/components/layout/scene-stage";
import type { Scene } from "@/config/mood";
import { cn } from "@/lib/utils";

type Service = { slug: string; name: string; href: string; scene: Scene };

/** 직군 글자 목록 + 큰 사진 한 장. 직군을 누르면 사진이 0.5초 동안 서서히 바뀐다 */
export function ServiceScenes({ first, services, title, eventName }: { first: Scene; services: Service[]; title: React.ReactNode; eventName: string }) {
  const scenes = useScenes(first);
  const current = services.find((s) => s.slug === scenes.current);

  return (
    <section className="lg:grid lg:min-h-svh lg:grid-cols-2 lg:pt-16" data-testid="home-categories" aria-label={`${eventName}에 필요한 직군`}>
      <div className="relative h-[52svh] min-h-[330px] overflow-hidden bg-[#3a322b] text-white lg:h-auto" data-testid="scene">
        <SceneStage scenes={scenes} all={services.map((s) => s.scene)} />
        <span aria-hidden className="absolute inset-0 bg-linear-to-t from-[#1f1813]/75 to-transparent to-60%" />
        <span aria-hidden className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#1f1813]/70 to-transparent lg:hidden" />
        <div className="absolute inset-x-6 bottom-5 lg:inset-x-10 lg:bottom-10" aria-live="polite">
          {current ? (
            <div key={current.slug} className="soft-in">
              <p className="serif text-[30px] leading-[1.4] lg:text-[44px]" data-testid="scene-name">{current.name}</p>
              <Link href={current.href} className="inline-flex min-h-11 items-center gap-2 text-[15px]" data-testid="scene-link">{current.name} 메이트 보기<ArrowRight aria-hidden className="size-4" strokeWidth={1.4} /></Link>
            </div>
          ) : title}
        </div>
      </div>
      <div className="px-6 pt-4 pb-2 lg:flex lg:flex-col lg:justify-center lg:px-16">
        <ul className="grid grid-cols-2 gap-x-6 lg:gap-x-12">
          {services.map((s) => {
            const on = current?.slug === s.slug;
            return (
              <li key={s.slug}>
                <button type="button" onClick={() => scenes.choose(s.slug, s.scene)} aria-pressed={on} data-testid="event-service" data-slug={s.slug}
                  className={cn("flex min-h-11 w-full items-center justify-between gap-2 text-left text-[16px] break-keep transition-colors duration-500 lg:min-h-14 lg:text-[18px]", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {s.name}{on && <Check aria-hidden className="soft-in size-4 shrink-0" strokeWidth={1.4} />}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
