import { BUSINESS_REGIONS } from "@/lib/business/business-number";
import { formatClock } from "@/lib/format";

const TIMES = Array.from({ length: 34 }, (_, i) => `${String(6 + Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

/** 행사 시작 시간·지역·상세 장소. 모두 "아직 미정"으로 둘 수 있고, 안내용이라 예약 단위(하루)는 바뀌지 않는다 */
export function EventInfoFields({ start, region, venue, hall = false }: { /** 웨딩홀은 장소가 곧 상품이라 시간만 묻는다 */ hall?: boolean; start?: string | null; region?: string | null; venue?: string | null }) {
  const times = start && !TIMES.includes(start) ? [start, ...TIMES] : TIMES;
  return (
    <div className="flex flex-col gap-4" data-testid="event-info-fields">
      <div className={hall ? "" : "grid grid-cols-2 gap-3"}>
        <label className="flex min-w-0 flex-col gap-2 text-sm font-semibold">시작 시간
          <select name="start" defaultValue={start ?? ""} className="h-12 w-full text-[16px] font-normal"><option value="">아직 미정</option>{times.map((t) => <option key={t} value={t}>{formatClock(t)}</option>)}</select>
        </label>
        {!hall && <label className="flex min-w-0 flex-col gap-2 text-sm font-semibold">지역
          <select name="region" defaultValue={region ?? ""} className="h-12 w-full text-[16px] font-normal"><option value="">아직 미정</option>{BUSINESS_REGIONS.map((r) => <option key={r} value={r}>{r}</option>)}</select>
        </label>}
      </div>
      {!hall && <label className="flex flex-col gap-2 text-sm font-semibold">상세 장소
        <input name="venue" defaultValue={venue ?? ""} maxLength={200} placeholder="아직 미정이면 비워 두세요" className="h-12 w-full text-[16px] font-normal" />
      </label>}
      <p className="text-[14px] break-keep text-muted-foreground">{hall ? "시간은 나중에 고칠 수 있습니다." : "상세 장소는 예약이 확정된 메이트에게만 보입니다. 시간과 장소는 나중에 고칠 수 있습니다."}</p>
    </div>
  );
}
