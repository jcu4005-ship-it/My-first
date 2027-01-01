import { DayMark } from "@/components/layout/day-mark";
import { Thumb } from "@/components/media/thumb";
import { formatDate } from "@/lib/format";

/** 어떤 예약 이야기인지 화면 맨 위에서 사진과 이름으로 보여 준다 (결제·대화·변경·신고·후기, D-066) */
export function BookingHead({ thumb, title, sub, day, children }: { thumb?: { src: string | null; service: string }; title: string; sub?: string; day: string; children?: React.ReactNode }) {
  return (
    <div className="pane mt-2 flex items-center gap-4 p-4" data-testid="booking-head">
      {thumb ? <Thumb {...thumb} size={84} /> : <DayMark day={day} />}
      <div className="min-w-0 flex-1">
        <p className="text-[18px] leading-snug font-semibold! break-keep">{title}</p>
        {sub && <p className="truncate text-[16px] text-muted-foreground">{sub}</p>}
        <p className="text-[16px] font-semibold! text-[var(--brand)]">{formatDate(day)}</p>
        {children}
      </div>
    </div>
  );
}
