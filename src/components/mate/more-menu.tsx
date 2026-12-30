"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Dots } from "./icons";

export type MoreItem = { label: string; href: string } | { label: string; onSelect: () => void; testId?: string };

/** 화면 제목 오른쪽의 더보기 (점 세 개): 매일 쓰지 않는 메뉴를 모아 둔다 */
export function MoreMenu({ items }: { items: MoreItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  const cls = "flex min-h-12 w-full items-center px-4 text-left text-[16px] hover:bg-muted";
  return (
    <div ref={box} className="relative -my-1 -mr-2.5 shrink-0">
      <button type="button" aria-label="더보기" aria-expanded={open} onClick={() => setOpen(!open)} className="flex size-11 items-center justify-center" data-testid="more-menu"><Dots /></button>
      {open && (
        <ul className="absolute top-full right-2.5 z-20 w-56 border border-[#b9b5ae] bg-background py-1" data-testid="more-list">
          {items.map((i) => <li key={i.label}>{"href" in i ? <Link href={i.href} className={cls} onClick={() => setOpen(false)}>{i.label}</Link> : <button type="button" className={cls} onClick={() => { setOpen(false); i.onSelect(); }} data-testid={i.testId}>{i.label}</button>}</li>)}
        </ul>
      )}
    </div>
  );
}
