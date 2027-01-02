"use client";

import { useEffect, useRef, useState } from "react";

import { InSiteBack as Back } from "@/components/layout/in-site-back";
import { Photo } from "@/components/media/photo";

/** 상품 상세 맨 위: 큰 사진 위에 뒤로 가기와 하트만. 사진(없으면 본문 제목)이 지나가면 이름 줄이 위에 붙는다 */
export function DetailTop({ src, alt, title, back, heart }: { src?: string | null; alt: string; title: string; back: string; heart: React.ReactNode }) {
  const photo = useRef<HTMLDivElement>(null);
  const [past, setPast] = useState(false);
  useEffect(() => {
    if (!photo.current) return;
    const io = new IntersectionObserver(([e]) => setPast(!e.isIntersecting), { rootMargin: "-64px 0px 0px 0px" });
    io.observe(photo.current);
    return () => io.disconnect();
  }, []);
  const bar = "z-30 flex h-16 items-center gap-1 bg-background px-5 lg:hidden";
  const name = <span className="min-w-0 truncate text-[20px] font-semibold!">{title}</span>;
  if (!src) return (
    <>
      <div className={`sticky top-0 -mx-5 lg:static lg:mx-0 lg:flex! lg:px-0 ${bar}`} data-testid="detail-bar"><Back href={back} className="-ml-3" />{past && name}<span className="relative -mr-2.5 ml-auto">{heart}</span></div>
      <div className="relative"><div ref={photo} aria-hidden className="pointer-events-none absolute h-24 w-px" /></div>
    </>
  );
  return (
    <>
      <div ref={photo} className="relative mt-3 aspect-[11/10] overflow-hidden rounded-[20px] bg-muted lg:mt-0 lg:aspect-[4/3]" data-testid="detail-hero">
        <Photo src={src} alt={alt} priority sizes="(min-width: 1024px) 720px, 100vw" fallback={null} />
        <Back href={back} className="absolute top-2 left-2 rounded-full bg-white text-foreground" />
        {heart}
      </div>
      {past && <div className={`fixed inset-x-0 top-0 ${bar}`} data-testid="detail-bar"><Back href={back} className="-ml-3" />{name}</div>}
    </>
  );
}
