"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Photo } from "@/components/media/photo";

type Nav = { canGoBack: boolean; currentEntry: { index: number } | null; entries: () => { url: string | null }[] };

/** 고르던 목록에서 왔으면 조건 그대로 돌아가고, 바로 들어왔으면 그 직군 목록으로 간다 */
function Back({ href, className }: { href: string; className: string }) {
  const router = useRouter();
  return (
    <Link href={href} aria-label="뒤로" data-testid="back-link" className={`grid size-11 shrink-0 place-items-center active:opacity-60 ${className}`} onClick={(e) => {
      const nav = (window as unknown as { navigation?: Nav }).navigation;
      const from = nav?.canGoBack && nav.currentEntry ? nav.entries()[nav.currentEntry.index - 1]?.url : null;
      if (from && /^\/(providers|products|events|plan|me)(\/|$)/.test(new URL(from).pathname)) { e.preventDefault(); router.back(); }
    }}><ChevronLeft aria-hidden className="size-7" strokeWidth={1.6} /></Link>
  );
}

/** 상품 상세 맨 위: 큰 사진 위에 뒤로 가기와 하트만. 사진이 지나가면 이름 줄이 위에 붙는다. 사진이 없으면 이름 줄만 */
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
  if (!src) return <div className={`sticky top-0 -mx-5 lg:static lg:mx-0 lg:flex! lg:px-0 ${bar}`} data-testid="detail-bar"><Back href={back} className="-ml-3" />{name}<span className="relative -mr-2.5 ml-auto">{heart}</span></div>;
  return (
    <>
      <div ref={photo} className="relative -mx-5 h-[320px] overflow-hidden bg-muted lg:mx-0 lg:h-auto lg:aspect-[4/3]" data-testid="detail-hero">
        <Photo src={src} alt={alt} priority sizes="(min-width: 1024px) 720px, 100vw" fallback={null} />
        <Back href={back} className="absolute top-2 left-2 text-white drop-shadow-[0_0_2px_rgb(0_0_0/.6)]" />
        {heart}
      </div>
      {past && <div className={`fixed inset-x-0 top-0 ${bar}`} data-testid="detail-bar"><Back href={back} className="-ml-3" />{name}</div>}
    </>
  );
}
