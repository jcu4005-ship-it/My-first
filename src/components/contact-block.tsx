import { ActionForm } from "@/components/forms/action-form";
import { setContactAction } from "@/app/me/reservations/contact-actions";
import type { ReservationContact } from "@/lib/products/reservations";

/** 확정된 예약의 연락처 교환: 상대 연락처 표시 + 내 연락처 남기기 */
export function ContactBlock({ reservationId, contact, otherLabel }: { reservationId: string; contact?: ReservationContact; otherLabel: string }) {
  return (
    <div className="mt-3 border-t pt-3 text-sm" data-testid="contact-block">
      <p>
        {otherLabel} 연락처: {contact?.theirs ? <strong data-testid="contact-theirs">{contact.theirs}</strong> : <span className="text-muted-foreground">아직 남기지 않았어요</span>}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">내 연락처{contact?.mine ? `: ${contact.mine}` : "를 남기면 상대방에게만 보여요 (전화번호나 카카오톡 ID 등)"}</p>
      <ActionForm action={setContactAction} hidden={{ id: reservationId }} label={contact?.mine ? "연락처 수정" : "연락처 남기기"} note={{ name: "contact", placeholder: "예: 010-0000-0000" }} testId="contact-form" className="mt-2" />
    </div>
  );
}
