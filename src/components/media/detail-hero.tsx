import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Cover } from "@/components/media/cover";

/** 상세 표지: 휴대폰에서는 화면을 가득 채우는 세로 사진. 제목 판(.plate)이 사진 아래쪽을 덮고 올라온다 */
export function DetailHero({ src, alt, word, seed, count, back, backLabel }: { src?: string | null; alt: string; word: string; seed: string; count: number; back: string; backLabel: string }) {
  return (
    <div className="relative aspect-[4/5] max-h-[78svh] w-full overflow-hidden bg-[#dfe3e8] sm:aspect-[16/9] lg:aspect-[2/1] lg:max-h-[640px]" data-testid="detail-hero">
      <Cover src={src} alt={alt} word={word} seed={seed} priority sizes="100vw" />
      <Link href={back} aria-label={backLabel} className="absolute top-0 left-0 flex size-14 items-center justify-center bg-white text-[#1b2636]"><ArrowLeft aria-hidden className="size-6" /></Link>
      {count > 1 && <a href="#photos" className="absolute top-0 right-0 flex h-14 items-center bg-[#1b2636] px-5 text-[14px] font-semibold text-white">사진 {count}장</a>}
    </div>
  );
}
