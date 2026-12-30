"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Check } from "lucide-react";

import type { Scene } from "@/config/mood";
import { cn } from "@/lib/utils";

type Service = { slug: string; name: string; href: string; scene: Scene };

const SIZES = "(min-width: 1024px) 50vw, 100vw";

function Shot({ scene, priority, onLoad }: { scene: Scene; priority?: boolean; onLoad?: () => void }) {
  return (
    <Image src={scene.src} alt="" fill sizes={SIZES} priority={priority} loading={priority ? undefined : "eager"} unoptimized={/^https?:/.test(scene.src)} onLoad={onLoad} className="object-cover"
      style={{ objectPosition: scene.at, transform: scene.zoom ? `scale(${scene.zoom})` : undefined, transformOrigin: scene.at, filter: scene.dim ? `brightness(${scene.dim}) sepia(.28)` : "sepia(.08)" }} />
  );
}

/** 직군 글자 목록 + 큰 사진 한 장. 직군을 누르면 사진이 0.5초 동안 서서히 바뀐다 */
export function ServiceScenes({ first, services, title, eventName }: { first: Scene; services: Service[]; title: React.ReactNode; eventName: string }) {
  const [stack, setStack] = useState<{ id: number; slug: string | null; scene: Scene; loaded: boolean }[]>([{ id: 0, slug: null, scene: first, loaded: true }]);
  const [warm, setWarm] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWarm(true), 1200); return () => clearTimeout(t); }, []); // 첫 화면이 뜬 뒤 나머지 사진을 미리 받아 둔다
  const current = services.find((s) => s.slug === stack[stack.length - 1].slug);
  const choose = (s: Service) => current?.slug !== s.slug && setStack((prev) => [...prev.slice(-2), { id: prev[prev.length - 1].id + 1, slug: s.slug, scene: s.scene, loaded: false }]);
  const files = [...new Map(services.map((s) => [s.scene.src, s.scene])).values()];

  return (
    <section className="lg:grid lg:min-h-svh lg:grid-cols-2 lg:pt-16" data-testid="home-categories" aria-label={`${eventName}에 필요한 직군`}>
      <div className="relative h-[52svh] min-h-[330px] overflow-hidden bg-[#3a322b] text-white lg:h-auto" data-testid="scene">
        {warm && files.map((s) => <span key={s.src} aria-hidden className="absolute inset-0 opacity-0"><Shot scene={s} /></span>)}
        {stack.map((s) => (
          <span key={s.id} aria-hidden className={cn("absolute inset-0", s.id > 0 && (s.loaded ? "soft-in" : "opacity-0"))} data-scene={s.slug ?? "first"}>
            <span className={cn("absolute inset-0", s.id === 0 && "drift")}><Shot scene={s.scene} priority={s.id === 0} onLoad={() => setStack((prev) => prev.map((x) => (x.id === s.id ? { ...x, loaded: true } : x)))} /></span>
          </span>
        ))}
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
                <button type="button" onClick={() => choose(s)} aria-pressed={on} data-testid="event-service" data-slug={s.slug}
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
