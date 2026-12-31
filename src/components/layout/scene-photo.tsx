import Image from "next/image";

import type { Scene } from "@/config/mood";

/** 제목 뒤에 까는 큰 연출 사진 (부모가 relative 와 크기를 정한다) */
export function ScenePhoto({ scene, drift = false, sizes = "(min-width: 1024px) 50vw, 100vw" }: { scene: Scene; drift?: boolean; sizes?: string }) {
  return (
    <span aria-hidden className={`absolute inset-0 ${drift ? "drift" : ""}`} data-testid="scene-photo">
      <Image src={scene.src} alt="" fill sizes={sizes} priority unoptimized={/^https?:/.test(scene.src)} className="object-cover"
        style={{ objectPosition: scene.at, transform: scene.zoom ? `scale(${scene.zoom})` : undefined, transformOrigin: scene.at, filter: scene.dim ? `brightness(${scene.dim}) sepia(.28)` : "sepia(.08)" }} />
    </span>
  );
}
