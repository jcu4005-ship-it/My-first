import { Sparkles } from "lucide-react";

import { Photo } from "@/components/media/photo";
import { SERVICE_ICON, serviceHue } from "@/config/service-icons";

/**
 * 표지: 메이트가 올린 실제 사진이 있으면 사진, 없으면 직군 그림 (D-065).
 * 분위기 사진을 대신 넣어 실제 작업처럼 꾸미지 않는다. 부모가 크기(aspect-*)와 relative 를 정한다.
 */
export function Cover({ src, alt, service, sizes, priority, className }: { src?: string | null; alt: string; /** 직군 주소 이름 */ service?: string | null; sizes?: string; priority?: boolean; className?: string }) {
  const Icon = SERVICE_ICON[service ?? ""] ?? Sparkles;
  return (
    <Photo src={src} alt={alt} sizes={sizes} priority={priority} className={className} fallback={
      <span aria-hidden data-hue={serviceHue(service)} className="no-photo absolute inset-0 grid place-items-center [container-type:size]"><Icon className="size-[38cqmin]" strokeWidth={1.4} /></span>
    } />
  );
}
