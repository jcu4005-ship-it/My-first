import { cn } from "@/lib/utils";

/** 메이트가 올린 작업 영상. 첫 장면을 보여 주고, 누르면 그 자리에서 재생한다. 재생하지 못하는 기기에는 주소를 준다 */
export function WorkVideo({ src, label, className }: { src: string; label: string; className?: string }) {
  return (
    <video controls playsInline preload="metadata" src={`${src}#t=0.1`} aria-label={label} className={cn("max-h-[70vh] w-full rounded-[20px] bg-black", className)} data-testid="work-video">
      <a href={src}>{label}</a>
    </video>
  );
}
