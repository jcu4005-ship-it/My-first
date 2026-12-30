import { LogoSymbol } from "@/components/brand/logo";
import { Photo } from "@/components/media/photo";
import { cn } from "@/lib/utils";

const FIELDS = ["bg-[#1b2636] text-[#e9d7c5]", "bg-[#e9d7c5] text-[#1b2636]", "bg-[#dfe3e8] text-[#1b2636]", "bg-[#46566d] text-white"] as const;

/** 글자로 색 면을 고정해서 고른다 (같은 전문가는 늘 같은 색) */
function field(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return FIELDS[h % FIELDS.length];
}

/**
 * 표지: 실제 사진이 있으면 사진, 없으면 이름을 세로로 크게 쓴 활자 표지 (의자 원은 로고 심볼).
 * 사진이 있는 것처럼 꾸미지 않는다. 부모가 크기(aspect-*)와 relative 를 정한다.
 */
export function Cover({ src, alt, word, seed, sizes, priority, className }: { src?: string | null; alt: string; word: string; seed: string; sizes?: string; priority?: boolean; className?: string }) {
  const text = word.replace(/\s+/g, " ").trim().slice(0, 12);
  return (
    <Photo src={src} alt={alt} sizes={sizes} priority={priority} className={className} fallback={
      <span aria-hidden className={cn("absolute inset-0 block overflow-hidden [container-type:size]", field(seed))}>
        <LogoSymbol className="absolute -bottom-[22cqmin] -left-[22cqmin] w-[88cqmin] opacity-20" />
        <span className="absolute top-[7cqmin] right-[7cqmin] leading-none font-extrabold tracking-[-0.02em] whitespace-nowrap [writing-mode:vertical-rl]" style={{ fontSize: `min(26cqmin, ${Math.floor(82 / Math.max(text.length, 1))}cqh)` }}>{text}</span>
      </span>
    } />
  );
}
