"use client";

import { usePathname, useRouter } from "next/navigation";

import { formatMonthDay } from "@/lib/format";
import { saveTrip } from "@/lib/trip-memory";
import { withTrip, type Trip } from "@/lib/trip";

const CELL = "relative min-w-0 px-4 py-2.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[#9b2c5e] first:rounded-l-[14px] last:rounded-r-[14px]";
const OVER = "absolute inset-0 h-full! w-full cursor-pointer opacity-0"; // 기본 고르기 창을 그대로 쓰고 모양만 덮는다

/** 웨딩 홈의 날짜·지역 한 줄. 고르면 주소에 실려 아래의 모든 찾기 링크로 이어진다 */
export function TripRow({ trip, today, last, regions }: { trip: Trip; today: string; last: string; regions: readonly string[] }) {
  const router = useRouter(), path = usePathname();
  const go = (next: Trip) => { saveTrip(next); router.replace(withTrip(path, next), { scroll: false }); };
  return (
    <div className="mb-[18px] grid grid-cols-2 rounded-[14px] border border-[#d9cbc8] bg-white lg:max-w-md" role="group" aria-label="행사 날짜와 지역" data-testid="home-trip">
      <label className={`${CELL} border-r border-[#ece2df]`}>
        <span className="block text-[14px] text-[#5a4d54]">날짜</span>
        <b className="block truncate text-[16px] font-semibold" data-testid="home-trip-day-text">{trip.day ? formatMonthDay(trip.day) : "고르기"}</b>
        <input key={trip.day ?? ""} type="date" min={today} max={last} defaultValue={trip.day ?? ""} aria-label="행사 날짜" className={OVER} data-testid="home-trip-day"
          onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* 직접 입력할 수 있다 */ } }}
          onChange={(e) => { const day = e.currentTarget.value; if (!day || (day >= today && day <= last)) go({ ...trip, day: day || undefined }); }} />
      </label>
      <label className={CELL}>
        <span className="block text-[14px] text-[#5a4d54]">지역</span>
        <b className="block truncate text-[16px] font-semibold" data-testid="home-trip-region-text">{trip.region ?? "고르기"}</b>
        <select value={trip.region ?? ""} aria-label="행사 지역" className={OVER} data-testid="home-trip-region" onChange={(e) => go({ ...trip, region: e.currentTarget.value || undefined })}>
          <option value="">전국</option>
          {regions.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </label>
    </div>
  );
}
