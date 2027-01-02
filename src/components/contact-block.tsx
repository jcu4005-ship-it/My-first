import { ActionForm } from "@/components/forms/action-form";
import { setContactAction } from "@/app/me/reservations/contact-actions";
import type { ReservationContact } from "@/lib/products/reservations";

/** 확정된 예약의 연락처 교환: 상대 연락처 표시 + 내 연락처 남기기 */
export function ContactBlock({ reservationId, contact, otherLabel, past }: { /** 지난 예약에는 새 연락처를 남길 수 없다 */ past: boolean; reservationId: string; contact?: ReservationContact; otherLabel: string }) {
  if (contact?.hidden) return <p className="mt-3 border-t border-border pt-4 text-[16px] text-muted-foreground" data-testid="contact-hidden">행사가 끝난 지 30일이 지나 서로의 연락처를 가렸습니다.</p>;
  if (past && !contact?.theirs && !contact?.mine) return null;
  return (
    <div className="mt-3 border-t border-border pt-4 text-[16px]" data-testid="contact-block">
      <p>
        {otherLabel} 연락처: {contact?.theirs ? <strong data-testid="contact-theirs">{contact.theirs}</strong> : <span className="text-muted-foreground">아직 남기지 않았습니다</span>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">내 연락처{contact?.mine ? `: ${contact.mine}` : past ? ": 남기지 않았습니다" : "를 남기면 상대방에게만 보입니다 (전화번호나 카카오톡 ID 등)"}</p>
      {past && <p className="mt-1 text-[14px] text-muted-foreground">행사 30일 뒤부터는 보이지 않습니다.</p>}
      {!past && <ActionForm action={setContactAction} hidden={{ id: reservationId }} label={contact?.mine ? "연락처 고치기" : "연락처 남기기"} note={{ name: "contact", placeholder: "예: 010-0000-0000" }} done="연락처를 남겼습니다" testId="contact-form" className="mt-3 gap-3" buttonClassName="w-full" />}
    </div>
  );
}
