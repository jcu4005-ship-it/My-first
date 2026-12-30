import { Photo } from "@/components/media/photo";

/** 글자를 얹는 큰 사진. 아래로 갈수록 어두워지는 덮개는 장식이 아니라 흰 글자를 읽기 위한 것이다. 사진이 없으면 네이비 면 */
export function HeroPhoto({ src, alt, sizes = "100vw", priority = false, soft = false }: { src?: string | null; alt: string; sizes?: string; priority?: boolean; /** 글자가 아래에만 있을 때 위쪽 사진을 밝게 둔다 */ soft?: boolean }) {
  return (
    <span className="absolute inset-0 block bg-[#1b2636]">
      <Photo src={src} alt={alt} priority={priority} sizes={sizes} fallback={null} />
      {src && <span aria-hidden className={`absolute inset-0 bg-linear-to-b ${soft ? "from-transparent via-[#141c28]/15 to-[#141c28]/85" : "from-[#141c28]/45 via-[#141c28]/40 to-[#141c28]/75"}`} />}
    </span>
  );
}
