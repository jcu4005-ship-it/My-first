import { Photo } from "@/components/media/photo";

type Shot = { url: string | null; alt: string };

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
