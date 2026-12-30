import { Photo } from "@/components/media/photo";
import { cn } from "@/lib/utils";

/** 작업 사진 이어 보기: 장마다 비율과 자리가 달라진다 (가득 → 왼쪽 세로 → 오른쪽 낮은 가로) */
const SHAPES = ["col-span-12 aspect-[4/3] -mx-4 sm:mx-0", "col-span-7 aspect-[3/4]", "col-span-5 aspect-square self-end", "col-span-5 aspect-[3/4]", "col-span-7 aspect-[5/4] self-end"];

export function PhotoStory({ photos, className }: { photos: { url: string | null; alt: string }[]; className?: string }) {
  return (
    <ul className={cn("grid grid-cols-12 gap-3 sm:gap-5", className)}>
      {photos.map((f, i) => (
        <li key={i} className={cn("relative overflow-hidden bg-[#dfe3e8]", SHAPES[i % SHAPES.length])}><Photo src={f.url} alt={f.alt} sizes="(min-width: 1024px) 700px, 100vw" fallback={null} /></li>
      ))}
    </ul>
  );
}
