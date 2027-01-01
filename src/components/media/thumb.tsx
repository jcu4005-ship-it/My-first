import { Cover } from "@/components/media/cover";

/** 목록 앞의 네모 사진. 메이트가 올린 사진이 없으면 직군 그림 */
export function Thumb({ src, service, size = 80 }: { src?: string | null; service?: string | null; size?: number }) {
  return <span className="relative block shrink-0 overflow-hidden rounded-2xl bg-muted" style={{ width: size, height: size }}><Cover src={src} alt="" service={service} sizes={`${size}px`} /></span>;
}
