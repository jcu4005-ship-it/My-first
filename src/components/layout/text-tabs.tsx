"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

/** 탭: 한 줄로 붙여 두고, 고른 것은 굵은 글씨 + 굵은 밑줄 */
export function TextTabs({ label, items, testId, className = "" }: { label: string; items: { key: string; href: string; name: string; active: boolean; testId?: string }[]; testId?: string; className?: string }) {
  const nav = useRef<HTMLElement>(null);
  const current = items.find((i) => i.active)?.key;
  useEffect(() => { // 옆으로 넘기는 줄에서 고른 것이 화면 밖에 숨지 않게
    const row = nav.current, on = row?.querySelector("[aria-current]");
    if (row && on) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - 20;
  }, [current]);
  return (
    <nav ref={nav} aria-label={label} data-testid={testId} className={`tabs ${className}`}>
      {items.map((i) => <Link key={i.key} href={i.href} data-testid={i.testId} aria-current={i.active ? "page" : undefined} className="tab">{i.name}</Link>)}
    </nav>
  );
}
