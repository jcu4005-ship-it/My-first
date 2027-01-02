import { Blue } from "@/components/layout/blue";
import { SiteFooter } from "@/components/site-footer";
import { cn } from "@/lib/utils";

import { MateHeader } from "./mate-header";

/** 기준 견본을 따르는 메이트 센터 화면 틀. 바닥글은 첫 화면 아래에서 시작한다 */
export function MatePage({ children, testId, className, wide, ...rest }: { /** PC에서 두 칸으로 나누는 화면 */ wide?: boolean; children: React.ReactNode; testId: string; className?: string; "data-product-status"?: string }) {
  return (
    <Blue className="mate-ui">
      <MateHeader />
      <main className={cn("mx-auto min-h-[calc(100dvh-4rem)] w-full max-w-[640px] flex-1 pb-12", wide && "lg:max-w-6xl", className)} data-testid={testId} {...rest}>{children}</main>
      <SiteFooter />
    </Blue>
  );
}
