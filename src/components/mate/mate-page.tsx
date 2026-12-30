import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { cn } from "@/lib/utils";

import { MateHeader } from "./mate-header";

/** 기준 견본을 따르는 메이트 화면 틀 (홈·예약·일정). 바닥글은 첫 화면 아래에서 시작한다 */
export function MatePage({ children, testId, className }: { children: React.ReactNode; testId: string; className?: string }) {
  return (
    <Blue className="mate-ui">
      <MateHeader />
      <main className={cn("mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-[640px] flex-1 pb-12", className)} data-testid={testId}>{children}</main>
      <SiteFooter />
    </Blue>
  );
}
