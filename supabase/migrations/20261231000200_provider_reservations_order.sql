-- 사업자 예약 목록 정렬 수정: 예약이 200건을 넘어도 응답 대기·앞으로 있을 예약이 먼저 보이도록
-- (기존: 행사일 오름차순 + 200건 제한 → 지난 예약이 쌓이면 앞으로의 예약이 잘림). 같은 이름·같은 반환 형태로 교체.
create or replace function public.provider_reservations(p_status text default null)
returns table (
  id uuid, product_id uuid, product_title text, customer_nickname text, event_day date, status text,
  selected_options jsonb, starting_price integer, customer_note text, provider_note text,
  requested_at timestamptz, responded_at timestamptz, is_past boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.product_id, r.product_title, c.nickname, r.event_day, r.status,
         r.selected_options, r.starting_price, r.customer_note, r.provider_note, r.requested_at, r.responded_at,
         r.event_day < (now() at time zone 'Asia/Seoul')::date
    from public.product_reservations r
    join public.profiles c on c.id = r.customer_id
   where r.provider_id = auth.uid() and (p_status is null or r.status = p_status)
   order by (r.status = 'requested') desc,
            (r.event_day >= (now() at time zone 'Asia/Seoul')::date) desc,
            case when r.event_day >= (now() at time zone 'Asia/Seoul')::date then r.event_day end asc,
            r.event_day desc, r.requested_at
   limit 200
$$;
