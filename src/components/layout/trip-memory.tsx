"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

import { kstToday } from "@/lib/products/schedule";
import { readTrip } from "@/lib/trip";
import { savedTrip, saveTrip, tripHref, useSavedTrip } from "@/lib/trip-memory";

const LISTS = ["/events/wedding", "/providers", "/products", "/plan"];

/** 주소의 날짜와 지역을 기억하고, 조건 없이 들어온 찾기 화면에는 기억한 것을 채운다. 주소에 값이 있으면 주소가 먼저다 */
export function TripMemory() {
  const path = usePathname() ?? "", search = useSearchParams()?.toString() ?? "", router = useRouter();
  useEffect(() => {
    if (!/^\/(events\/wedding|providers|products|plan)(\/|$)/.test(path)) return;
    const q = new URLSearchParams(search), here = readTrip(Object.fromEntries(q), kstToday());
    if (here.day || here.region) return saveTrip(here);
    const kept = savedTrip();
    if (!LISTS.includes(path) || q.has("q") || q.has("page") || !(kept.day || kept.region)) return;
    q.delete("day"); q.delete("region"); q.delete("edit");
    router.replace(tripHref(q.size ? `${path}?${q}` : path, kept), { scroll: false });
  }, [path, search, router]);
  // "전국"이나 "날짜 지우기"를 누르면 화면이 바뀌기 전에 기억도 지운다
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const what = (e.target as Element | null)?.closest?.("[data-trip-clear]")?.getAttribute("data-trip-clear");
      if (!what) return;
      const { day, region } = savedTrip();
      saveTrip({ day: what === "region" ? day : undefined, region: what === "day" ? region : undefined });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}

/** 기억한 날짜와 지역을 들고 가는 링크 */
export function TripLink({ href, ...props }: Omit<React.ComponentProps<typeof Link>, "href"> & { href: string }) {
  return <Link {...props} href={tripHref(href, useSavedTrip())} />;
}
