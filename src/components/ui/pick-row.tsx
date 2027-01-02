import Link from "next/link";
import { Check } from "lucide-react";

/** 고르기 판의 한 줄: 누르면 바로 바뀌고, 지금 고른 것은 굵은 글씨와 체크로 보인다 */
export function PickRow({ href, on, children, testId, clears }: { /** 누르면 이 기기에 기억한 조건도 지운다 */ clears?: "day" | "region"; href: string; on: boolean; children: React.ReactNode; testId?: string }) {
  return <Link href={href} className="pick-row" aria-current={on ? "true" : undefined} data-testid={testId} data-trip-clear={clears}>{children}{on && <Check aria-hidden className="size-6 shrink-0" strokeWidth={1.6} />}</Link>;
}
