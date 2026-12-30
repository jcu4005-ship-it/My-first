import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Cover } from "@/components/media/cover";
import { Photo } from "@/components/media/photo";

type Shot = { url: string | null; alt: string };

/** 상품·메이트 화면의 큰 사진. 왼쪽 위에 뒤로 가기, 오른쪽 위에 사진 수 */
export function DetailPhoto({ src, alt, word, seed, count, back, backLabel }: { src?: string | null; alt: string; word: string; seed: string; count: number; back: string; backLabel: string }) {
  return (
    <div className="relative -mx-5 aspect-[1/1.06] overflow-hidden bg-muted text-white lg:mx-0 lg:aspect-[4/3]" data-testid="detail-hero">
      <Cover src={src} alt={alt} word={word} seed={seed} priority sizes="(min-width: 1024px) 720px, 100vw" />
      <span aria-hidden className="absolute inset-x-0 top-0 h-28 bg-linear-to-b from-[#1f1813]/70 to-transparent" />
      <Link href={back} aria-label={backLabel} className="absolute top-2 left-3 flex size-11 items-center justify-center"><ArrowLeft aria-hidden className="size-6" /></Link>
      {count > 1 && <a href="#photos" className="absolute top-2 right-5 flex h-11 items-center text-[14px]">사진 {count}장</a>}
    </div>
  );
}

/** 작은 사진 줄: 누르면 원본을 새 창에서 크게 본다 */
export function PhotoStrip({ photos, className = "", testId }: { photos: Shot[]; className?: string; testId?: string }) {
  return (
    <ul id="photos" className={`rail scroll-mt-20 gap-2 ${className}`} data-testid={testId}>
      {photos.map((f, i) => f.url && (
        <li key={i} className={i % 3 === 1 ? "w-[92px] sm:w-[140px]" : "w-[132px] sm:w-[210px]"}>
          <a href={f.url} target="_blank" rel="noopener" className="relative block h-[116px] overflow-hidden bg-muted sm:h-[170px]"><Photo src={f.url} alt={f.alt} sizes="210px" fallback={null} /></a>
        </li>
      ))}
    </ul>
  );
}
