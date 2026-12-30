import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Photo } from "@/components/media/photo";

type Shot = { url: string | null; alt: string };

/** 상품 사진: 시안처럼 위쪽 모서리를 계단 모양으로 도려낸 사진. 도려낸 자리에 뒤로 가기와 사진 수가 놓인다 */
export function NotchedPhoto({ src, alt, word, seed, count, back, backLabel }: { src?: string | null; alt: string; word: string; seed: string; count: number; back: string; backLabel: string }) {
  return (
    <div className="relative aspect-[1/1.06] w-full lg:aspect-[4/3]" data-testid="detail-hero">
      <div className="absolute inset-0 overflow-hidden rounded-2xl bg-[#ecdfd9] [clip-path:polygon(25%_0,80%_0,80%_13%,100%_13%,100%_100%,0_100%,0_15%,21%_15%)]"><Cover src={src} alt={alt} word={word} seed={seed} priority sizes="(min-width: 1024px) 720px, 100vw" /></div>
      <Link href={back} aria-label={backLabel} className="absolute top-0 left-0 flex size-11 items-center justify-center"><ArrowLeft aria-hidden className="size-6" /></Link>
      {count > 1 && <a href="#photos" className="absolute top-0 right-0 flex h-11 items-center text-[14px] font-medium">사진 {count}장</a>}
    </div>
  );
}

/** 작은 사진 줄: 누르면 원본을 새 창에서 크게 본다 */
export function PhotoStrip({ photos, className = "", testId }: { photos: Shot[]; className?: string; testId?: string }) {
  return (
    <ul id="photos" className={`rail scroll-mt-20 gap-2 ${className}`} data-testid={testId}>
      {photos.map((f, i) => f.url && (
        <li key={i} className={i % 3 === 1 ? "w-[92px] sm:w-[140px]" : "w-[132px] sm:w-[210px]"}>
          <a href={f.url} target="_blank" rel="noopener" className="relative block h-[116px] overflow-hidden rounded-xl bg-[#ecdfd9] sm:h-[170px]"><Photo src={f.url} alt={f.alt} sizes="210px" fallback={null} /></a>
        </li>
      ))}
    </ul>
  );
}
