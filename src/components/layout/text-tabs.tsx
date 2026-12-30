"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

/** 글자 갈래: 고른 것에만 밑줄 (시안의 소개·포트폴리오 탭) */
export function TextTabs({ label, items, size = "lg", testId }: { label: string; items: { key: string; href: string; name: string; active: boolean; testId?: string }[]; size?: "lg" | "sm"; testId?: string }) {
  const nav = useRef<HTMLElement>(null);
  const current = items.find((i) => i.active)?.key;
  useEffect(() => { // 옆으로 넘기는 줄에서 고른 것이 화면 밖에 숨지 않게
    const row = nav.current, on = row?.querySelector("[aria-current]");
    if (row && on) row.scrollLeft += on.getBoundingClientRect().left - row.getBoundingClientRect().left - 20;
  }, [current]);
  return (
    <nav ref={nav} aria-label={label} data-testid={testId} className={`no-scrollbar -mx-4 flex overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 ${size === "lg" ? "gap-x-5" : "gap-x-4"}`}>
      {items.map((i) => (
        <Link key={i.key} href={i.href} data-testid={i.testId} aria-current={i.active ? "page" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap border-b-2 ${size === "lg" ? "text-[16px]" : "text-[14.5px]"} ${i.active ? "w5 border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>{i.name}</Link>
      ))}
    </nav>
  );
}
