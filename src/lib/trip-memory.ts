"use client";

import { useSyncExternalStore } from "react";

import { kstToday } from "@/lib/products/schedule";
import { readTrip, withTrip, type Trip } from "@/lib/trip";

/* 마지막으로 고른 날짜와 지역을 이 기기에만 적어 둔다 (L1). 서버로 보내지 않고, 저장이 막힌 기기에서는 기억만 하지 않는다 */
const KEY = "trip";
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); window.addEventListener("storage", fn); return () => { listeners.delete(fn); window.removeEventListener("storage", fn); }; };
const raw = () => { try { return localStorage.getItem(KEY) ?? ""; } catch { return ""; } };

/** 기억한 값도 주소처럼 믿지 않는다: 지난 날짜와 없는 지역은 버린다 */
function parse(text: string): Trip {
  if (!text) return {}; // 미리 만드는 화면에서는 늘 비어 있다
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === "object" ? readTrip(v as Record<string, string>, kstToday()) : {};
  } catch { return {}; }
}
export const savedTrip = () => parse(raw());
export function saveTrip({ day, region }: Trip) {
  const next = day || region ? JSON.stringify({ day, region }) : "";
  if (next === raw()) return;
  try { if (next) localStorage.setItem(KEY, next); else localStorage.removeItem(KEY); } catch { /* 저장이 막힌 기기 */ }
  listeners.forEach((fn) => fn());
}

/** 조건을 실은 주소. 예산 구성은 예식장을 정했는지부터 묻도록 날짜와 지역이 채워진 시작 화면을 연다 */
export const tripHref = (path: string, trip: Trip) => withTrip(path, trip) + (path.startsWith("/plan") && (trip.day || trip.region) ? "&edit=1" : "");

export function useSavedTrip(): Trip {
  return parse(useSyncExternalStore(subscribe, raw, () => ""));
}
