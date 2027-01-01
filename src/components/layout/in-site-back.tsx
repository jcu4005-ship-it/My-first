"use client";

import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";

type Nav = { canGoBack: boolean; currentEntry: { index: number } | null; entries: () => { url: string | null }[] };

/** 고르던 목록에서 왔으면 조건 그대로 돌아가고, 바로 들어왔으면 그 직군 목록으로 간다 */
export function InSiteBack({ href, className }: { href: string; className: string }) {
  const router = useRouter();
  return (
    <Link href={href} aria-label="뒤로" data-testid="back-link" className={`grid size-11 shrink-0 place-items-center active:opacity-60 ${className}`} onClick={(e) => {
      const nav = (window as unknown as { navigation?: Nav }).navigation;
      const from = nav?.canGoBack && nav.currentEntry ? nav.entries()[nav.currentEntry.index - 1]?.url : null;
      if (from && new URL(from).origin === window.location.origin && /^\/(providers|products|events|plan|me)?(\/|$)/.test(new URL(from).pathname)) { e.preventDefault(); router.back(); }
    }}><ChevronLeft aria-hidden className="size-7" strokeWidth={1.6} /></Link>
  );
}
