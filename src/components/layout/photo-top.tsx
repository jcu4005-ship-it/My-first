import Image from "next/image";

import { SiteHeader } from "@/components/site-header";
import { mood } from "@/config/mood";
import { cn } from "@/lib/utils";

/** 화면 맨 위의 큰 사진 + 제목 (D-065). 분위기 연출용 사진이라 메이트의 작업 사진 자리에는 쓰지 않는다 */
export function PhotoTop({ photo, at, title, sub, header = true, className, children }: { photo: string; at?: string; title: React.ReactNode; sub?: React.ReactNode; /** 사진 위에 로고 줄을 얹는다 */ header?: boolean; className?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("photo-top", className)} data-on-photo>
      <Image src={mood(photo)} alt="" fill priority sizes="100vw" className="object-cover" style={{ objectPosition: at }} />
      <span aria-hidden className="photo-veil" />
      {header && <SiteHeader overlay />}
      <div className="photo-text">
        <h1>{title}</h1>
        {sub && <div className="mt-1 text-[16px] leading-[1.6] break-keep">{sub}</div>}
        {children}
      </div>
    </div>
  );
}
