"use client";

import { useState } from "react";
import Image from "next/image";

import { cn } from "@/lib/utils";

/**
 * 사진 자리. src가 있으면 사진을 꽉 채워 보여 주고, 없거나 불러오지 못하면 fallback(직군 그림)을 보여 줍니다.
 * - 원격 사진(프로그램 대표 사진 https 주소)은 최적화 서버를 거치지 않고 그대로 표시합니다.
 * - 세로 사진을 자를 때는 위쪽을 남긴다. 가운데를 남기면 인물 사진의 얼굴이 잘린다.
 * - 부모 요소가 크기(aspect-*, h-*)를 정해야 합니다.
 */
export function Photo({
  src,
  alt,
  fallback,
  priority = false,
  sizes = "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw",
  className,
}: {
  src?: string | null;
  alt: string;
  fallback: React.ReactNode;
  priority?: boolean;
  sizes?: string;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null); // 불러오지 못한 주소
  if (!src || src === broken) return <>{fallback}</>;
  return (
    <Image
      src={src}
      alt={alt}
      fill
      priority={priority}
      sizes={sizes}
      onError={() => setBroken(src)}
      unoptimized={/^https?:\/\//.test(src)}
      className={cn("object-cover object-top", className)}
    />
  );
}
