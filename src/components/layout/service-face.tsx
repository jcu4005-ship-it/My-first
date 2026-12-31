import Image from "next/image";
import { Bus, Cake, Gem, Gift, Sparkles, Utensils } from "lucide-react";

export type ServicePhoto = { src: string; at?: string } | null;
/** 아직 사진이 없는 직군은 그림으로 */
const ICON: Record<string, typeof Bus> = { wedding_car: Bus, return_gift: Gift, catering: Utensils, dessert: Cake, jewelry: Gem };

/** 직군 한 칸의 모양: 사진(없으면 그림) + 아래에 이름. 이 칸을 감싼 링크나 고르기 칸에 class="tile" 을 준다 (D-061) */
export function ServiceFace({ slug, name, photo, priority, children }: { slug: string; name: string; photo: ServicePhoto; priority?: boolean; children?: React.ReactNode }) {
  const Icon = ICON[slug] ?? Sparkles;
  return (
    <>
      <span className="tile-box">
        {photo
          ? <Image src={photo.src} alt="" fill sizes="(min-width: 1024px) 180px, 25vw" priority={priority} unoptimized={/^https?:/.test(photo.src)} className="object-cover" style={{ objectPosition: photo.at }} />
          : <Icon aria-hidden className="size-8" strokeWidth={1.4} />}
        {children}
      </span>
      {name}
    </>
  );
}
