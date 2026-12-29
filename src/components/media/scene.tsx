import { cn } from "@/lib/utils";

const KINDS = ["sc-navy", "sc-beige", "sc-sand", "sc-slate"] as const;

/** 글자(주소·이름)로 4가지 색 중 하나를 고정해서 고른다 (같은 상품은 늘 같은 색) */
export function sceneKind(seed: string): (typeof KINDS)[number] {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return KINDS[h % KINDS.length];
}

/** 사진이 아직 없을 때의 단색 자리. 실제 사진처럼 보이는 그림을 넣지 않는다. 부모가 크기를 정한다. */
export function Scene({ seed, className }: { seed: string; className?: string }) {
  return <span aria-hidden className={cn("scene absolute inset-0 block", sceneKind(seed), className)} />;
}
