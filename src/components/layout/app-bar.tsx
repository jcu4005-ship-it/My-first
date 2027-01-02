import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { InSiteBack } from "./in-site-back";

/** 안쪽 화면의 맨 윗줄: 뒤로 + 제목 + (있으면) 오른쪽 버튼. 휴대폰에서는 위에 붙어 있다. px-5 인 main 의 첫 자식으로 둔다 */
export function AppBar({ back, title, testId, inSite, children }: { back: string; /** 사이트 안에서 왔으면 바로 전 화면으로 돌아간다 */ inSite?: boolean; title: React.ReactNode; testId?: string; children?: React.ReactNode }) {
  return (
    <div className="sticky top-0 z-20 -mx-5 flex h-16 items-center gap-1 bg-background px-5 lg:static">
      {inSite ? <InSiteBack href={back} className="-ml-3" /> : <Link href={back} aria-label="뒤로" className="-ml-3 grid size-11 shrink-0 place-items-center active:bg-[#f6e6ea]" data-testid="back-link"><ChevronLeft aria-hidden className="size-6" strokeWidth={1.6} /></Link>}
      <h1 className="bar-title min-w-0 flex-1 truncate" data-testid={testId}>{title}</h1>
      {children}
    </div>
  );
}
