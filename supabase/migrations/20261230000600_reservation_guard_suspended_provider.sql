-- 활동 정지·입점 확인이 풀린 사업자는 새 예약을 확정할 수 없다 (상태 보호 트리거에 규칙 추가, 기존 규칙은 그대로)
create or replace function private.guard_product_reservation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_resched boolean := coalesce(current_setting('app.reservation_reschedule', true), '') = 'on';
begin
  if (new.product_id, new.version_id, new.provider_id, new.customer_id, new.product_title,
      new.starting_price, new.selected_options, new.customer_note, new.requested_at)
     is distinct from
     (old.product_id, old.version_id, old.provider_id, old.customer_id, old.product_title,
      old.starting_price, old.selected_options, old.customer_note, old.requested_at)
     or (new.event_day is distinct from old.event_day and not (v_resched and old.status = 'accepted' and new.status = 'accepted')) then
    raise exception '예약 요청의 기본 정보는 바꿀 수 없습니다' using errcode = '23514';
  end if;
  if new.status is distinct from old.status and not (
       (old.status = 'requested' and new.status in ('accepted', 'declined', 'cancelled'))
    or (old.status = 'accepted' and new.status = 'cancelled')) then
    raise exception '허용되지 않는 상태 변경입니다 (% → %)', old.status, new.status using errcode = '23514';
  end if;
  if new.status = 'accepted' and old.status is distinct from 'accepted' and not private.provider_is_listable(new.provider_id) then
    raise exception '활동이 중지된 사업자는 예약을 확정할 수 없어요' using errcode = '22023';
  end if;
  return new;
end;
$$;
