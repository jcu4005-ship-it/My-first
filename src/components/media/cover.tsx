import { LogoSymbol } from "@/components/brand/logo";
import { Photo } from "@/components/media/photo";
import { cn } from "@/lib/utils";

const FIELDS = ["bg-[#ecd3c9] text-[#1c1512]", "bg-[#e6dad3] text-[#1c1512]", "bg-[#3a2d27] text-[#ecd3c9]", "bg-[#d8c6bc] text-[#1c1512]"] as const;

/** 글자로 색 면을 고정해서 고른다 (같은 메이트는 늘 같은 색) */
function field(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FIELDS[h % FIELDS.length];
}

/**
 * 표지: 실제 사진이 있으면 사진, 없으면 의자 원(로고 심볼)과 이름을 넣은 색 면.
 * 사진이 있는 것처럼 꾸미지 않는다. 부모가 크기(aspect-*)와 relative 를 정한다.
 */
export function Cover({ src, alt, word, seed, sizes, priority, className }: { src?: string | null; alt: string; word: string; seed: string; sizes?: string; priority?: boolean; className?: string }) {
  const text = word.replace(/\s+/g, " ").trim().slice(0, 12);
  return (
    <Photo src={src} alt={alt} sizes={sizes} priority={priority} className={className} fallback={
      <span aria-hidden className={cn("cover-field absolute inset-0 block overflow-hidden [container-type:size]", field(seed))}>
        <LogoSymbol className="absolute top-1/2 left-1/2 w-[62cqmin] -translate-x-1/2 -translate-y-[58%] opacity-25" />
        <span className="absolute inset-x-[8cqmin] bottom-[8cqmin] truncate text-center text-[clamp(11px,8cqmin,22px)] leading-tight font-medium">{text}</span>
      </span>
    } />
  );
}
