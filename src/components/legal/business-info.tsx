import { BUSINESS_INFO, businessInfoRows, missingBusinessInfo, type BusinessInfoKey } from "@/config/business";
import { cn } from "@/lib/utils";

/**
 * 사업자 정보 표 (바닥글·약관·결제 화면 공통).
 * 값은 src/config/business.ts 에서만 읽습니다. 비어 있는 항목은 "준비 중"으로 적고, 채워야 할 목록은 docs/LAUNCH_BLOCKERS.md 에 둡니다 (I10).
 */
/** hideEmpty: 비어 있으면 아예 숨길 항목 (바닥글에서 법률 검토 전 고지 문구 자리를 공개 화면에 띄우지 않기 위함) */
export function BusinessInfoBlock({ compact = false, className, testId = "business-info", hideEmpty = [] }: { compact?: boolean; className?: string; testId?: string; hideEmpty?: BusinessInfoKey[] }) {
  const rows = businessInfoRows(BUSINESS_INFO).filter((r) => r.value || !hideEmpty.includes(r.key));
  const missing = missingBusinessInfo(BUSINESS_INFO);
  return (
    <div className={className} data-testid={testId} data-complete={missing.length === 0 ? "true" : "false"}>
      <dl className={cn("grid gap-x-6 gap-y-1.5 text-[14px] leading-relaxed", compact ? "sm:grid-cols-2" : "sm:grid-cols-[9rem_1fr] sm:gap-y-2 sm:text-sm")}>
        {rows.map((r) => (
          <div key={r.key} className={cn(compact ? "flex flex-wrap gap-x-2" : "contents")}>
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className={cn(!r.value && "text-muted-foreground")} data-placeholder={r.value ? undefined : "true"}>
              {r.value ?? (r.key === "mailOrderNumber" ? "신고 준비 중" : "준비 중")}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
