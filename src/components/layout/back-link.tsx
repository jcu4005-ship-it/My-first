import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** 안쪽 화면 맨 위의 돌아가기. 모든 화면이 같은 모양을 쓴다 */
export const BackLink = ({ href, label }: { href: string; label: string }) => <Link href={href} className="-ml-1.5 inline-flex min-h-11 items-center gap-0.5 pr-3 text-[16px] text-[#241a20] active:bg-[#f6e6ea]" data-testid="back-link"><ChevronLeft aria-hidden className="size-6" strokeWidth={1.75} />{label}</Link>;
