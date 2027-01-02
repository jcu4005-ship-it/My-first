"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

import { Cover } from "@/components/media/cover";

type Seen = { slug: string; title: string; provider: string; photo: string | null; service: string };
const KEY = "recent-products", MAX = 8;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const read = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };
const write = (rows: Seen[]) => { try { if (rows.length) localStorage.setItem(KEY, JSON.stringify(rows)); else localStorage.removeItem(KEY); } catch { /* 저장이 막힌 기기에서는 기록하지 않는다 */ } listeners.forEach((fn) => fn()); };
function parse(raw: string): Seen[] {
  try {
    const rows: unknown = JSON.parse(raw || "[]");
    return Array.isArray(rows) ? rows.filter((r): r is Seen => /^[A-Za-z0-9_-]{1,40}$/.test(r?.slug) && typeof r.title === "string" && typeof r.provider === "string") : [];
  } catch { return []; }
}

/** 본 상품을 이 기기에만 적어 둔다. 서버로 보내지 않는다 */
export function RememberView(p: Seen) {
  const { slug, title, provider, photo, service } = p;
  useEffect(() => { write([{ slug, title, provider, photo, service }, ...parse(read()).filter((r) => r.slug !== slug)].slice(0, MAX)); }, [slug, title, provider, photo, service]);
  return null;
}

/** 최근 본 상품. 가격은 그새 바뀔 수 있어 적지 않는다 */
export function RecentViews() {
  const rows = parse(useSyncExternalStore(subscribe, read, () => ""));
  if (rows.length === 0) return null;
  return (
    <section className="mx-auto max-w-6xl pt-9 lg:pt-20" aria-label="최근 본 상품" data-testid="home-recent">
      <div className="mb-4 flex items-center justify-between gap-3 px-5"><h2>최근 본 상품</h2><button type="button" className="btn px-3!" onClick={() => write([])}>기록 지우기</button></div>
      <ul className="rail gap-4 px-5">
        {rows.map((r) => (
          <li key={r.slug} className="w-[38vw] max-w-[180px]">
            <Link href={`/products/${r.slug}`} className="card block" data-testid="recent-product">
              <span className="relative block aspect-square overflow-hidden rounded-[20px] bg-muted"><Cover src={r.photo} alt="" service={r.service} sizes="180px" /></span>
              <span className="mt-2 line-clamp-2 text-[16px] leading-[1.4] font-semibold! break-keep">{r.title}</span>
              <span className="block truncate text-[14px] text-muted-foreground">{r.provider}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
