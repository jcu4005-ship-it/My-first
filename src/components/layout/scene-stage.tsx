"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import type { Scene } from "@/config/mood";
import { cn } from "@/lib/utils";

const SIZES = "(min-width: 1024px) 50vw, 100vw";

function Shot({ scene, priority, onLoad }: { scene: Scene; priority?: boolean; onLoad?: () => void }) {
  return (
    <Image src={scene.src} alt="" fill sizes={SIZES} priority={priority} loading={priority ? undefined : "eager"} unoptimized={/^https?:/.test(scene.src)} onLoad={onLoad} className="object-cover"
      style={{ objectPosition: scene.at, transform: scene.zoom ? `scale(${scene.zoom})` : undefined, transformOrigin: scene.at, filter: scene.dim ? `brightness(${scene.dim}) sepia(.28)` : "sepia(.08)" }} />
  );
}

/** 큰 사진 겹치기: 고른 사진이 다 받아진 뒤 이전 사진 위로 0.5초 동안 서서히 나타난다 */
export function useScenes(first: Scene) {
  const [stack, setStack] = useState<{ id: number; slug: string | null; scene: Scene; loaded: boolean }[]>([{ id: 0, slug: null, scene: first, loaded: true }]);
  const current = stack[stack.length - 1].slug;
  return {
    stack,
    current,
    choose: (slug: string, scene: Scene) => { if (slug !== current) setStack((prev) => [...prev.slice(-2), { id: prev[prev.length - 1].id + 1, slug, scene, loaded: false }]); },
    ready: (id: number) => setStack((prev) => prev.map((x) => (x.id === id ? { ...x, loaded: true } : x))),
  };
}

export function SceneStage({ scenes: { stack, ready }, all }: { scenes: ReturnType<typeof useScenes>; all: Scene[] }) {
  const [warm, setWarm] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWarm(true), 1200); return () => clearTimeout(t); }, []); // 첫 화면이 뜬 뒤 나머지 사진을 미리 받아 둔다
  return (
    <>
      {warm && [...new Map(all.map((s) => [s.src, s])).values()].map((s) => <span key={s.src} aria-hidden className="absolute inset-0 opacity-0"><Shot scene={s} /></span>)}
      {stack.map((s) => (
        <span key={s.id} aria-hidden className={cn("absolute inset-0", s.id > 0 && (s.loaded ? "soft-in" : "opacity-0"))} data-scene={s.slug ?? "first"}>
          <span className={cn("absolute inset-0", s.id === 0 && "drift")}><Shot scene={s.scene} priority={s.id === 0} onLoad={() => ready(s.id)} /></span>
        </span>
      ))}
    </>
  );
}
