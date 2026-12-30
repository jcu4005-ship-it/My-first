import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { Photo } from "@/components/media/photo";
import { Scene } from "@/components/media/scene";

/** 상세 화면 맨 위 사진. 휴대폰에서는 화면 끝까지 채우고 뒤로 가기·사진 수를 얹는다. 본문은 DetailSheet 가 사진 위로 겹쳐 올라온다 */
export function DetailHero({ src, alt, seed, count, back, backLabel }: { src?: string | null; alt: string; seed: string; count: number; back: string; backLabel: string }) {
  return (
    <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted sm:aspect-[21/9] lg:mx-auto lg:mt-6 lg:max-w-[69rem] lg:rounded-2xl" data-testid="detail-hero">
      <Photo src={src} alt={alt} priority sizes="(min-width: 1152px) 1152px, 100vw" fallback={<Scene seed={seed} />} />
      <Link href={back} aria-label={backLabel} className="absolute top-4 left-4 flex size-11 items-center justify-center rounded-full bg-white text-[#1b2636]"><ArrowLeft aria-hidden className="size-5" /></Link>
      {count > 1 && <span className="absolute right-4 bottom-10 rounded-full bg-[#141c28]/80 px-3 py-1 text-[13px] text-white lg:bottom-4">사진 {count}장</span>}
    </div>
  );
}
