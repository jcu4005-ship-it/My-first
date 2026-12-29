import { cn } from "@/lib/utils";

const KINDS = ["sc-hall", "sc-garden", "sc-studio", "sc-dusk"] as const;

/** 글자(주소·이름)로 4가지 장면 중 하나를 고정해서 고른다 (같은 상품은 늘 같은 모습) */
export function sceneKind(seed: string): (typeof KINDS)[number] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return KINDS[h % KINDS.length];
}

/** 사진이 아직 없을 때 보여 주는 사진 같은 장면(빛망울·부드러운 빛). 부모가 크기를 정한다. */
export function Scene({ seed, className, figure = true }: { seed: string; className?: string; figure?: boolean }) {
  return (
    <span aria-hidden className={cn("scene absolute inset-0 block", sceneKind(seed), className)}>
      <span className="bk" />
      {figure && <span className="fig" />}
    </span>
  );
}
