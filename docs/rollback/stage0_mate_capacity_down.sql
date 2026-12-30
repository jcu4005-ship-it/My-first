-- 0단계(20270104000100, 20270104000200) 되돌리기. 자동으로 실행되지 않는다.
-- 쓸 때: 대표 승인을 받고 이 내용을 새 마이그레이션 파일로 만들어 운영 DB 작업(production-db)으로 반영한다.
-- 예약·상품·회원 데이터는 지우지 않는다. daily_capacity 칸과 새 조회 함수는 남긴다 (이전 화면은 쓰지 않으므로 영향 없음).
-- 주의: 하루 2건 이상으로 늘린 메이트의 "같은 상품·같은 날 확정 2건"이 있으면 중단된다. 그 예약을 먼저 정리해야 한다.
do $$
begin
  if exists (select 1 from public.product_reservations where status = 'accepted' group by product_id, event_day having count(*) > 1) then
    raise exception '같은 상품·같은 날 확정 예약이 2건 이상 있어 되돌릴 수 없습니다';
  end if;
end;
$$;

drop trigger if exists product_reservations_capacity on public.product_reservations;
drop trigger if exists product_team_members_capacity on public.product_team_members;
create unique index if not exists product_reservations_one_accepted_per_day on public.product_reservations (product_id, event_day) where status = 'accepted';

-- 이전 방식은 확정된 날을 "닫힘"으로 저장한다
update public.product_availability a set state = 'closed'
 where a.state = 'open' and exists (select 1 from public.product_reservations r where r.product_id = a.product_id and r.event_day = a.day and r.status = 'accepted');

-- 바뀐 함수를 0단계 이전 내용으로 복원
CREATE OR REPLACE FUNCTION public.add_provider_portfolio_item(p_kind text, p_url text, p_title text, p_caption text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_count int;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if not exists (select 1 from public.provider_profiles where user_id = v_user and status = 'approved') then
    raise exception '승인된 전문가만 포트폴리오를 등록할 수 있습니다' using errcode = '42501';
  end if;
  select count(*) into v_count from public.provider_portfolio_items where provider_id = v_user;
  if v_count >= 40 then
    raise exception '포트폴리오는 최대 40개까지 등록할 수 있어요' using errcode = '22023';
  end if;
  insert into public.provider_portfolio_items (provider_id, kind, url, title, caption, sort_order)
  values (v_user, p_kind, btrim(coalesce(p_url, '')), btrim(coalesce(p_title, '')), btrim(coalesce(p_caption, '')), v_count + 1)
  returning id into v_id;
  update public.provider_profiles set last_active_at = now() where user_id = v_user;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_cancel_reservation(p_reservation_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then raise exception '취소 사유를 5자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소할 수 없어요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', provider_note = '운영팀 취소: ' || left(v_reason, 460), responded_at = now() where id = r.id;
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do update set state = 'open';
  perform private.notify(r.customer_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify(r.provider_id, 'reservation.admin_cancelled', '운영팀이 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'reservation.admin_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_reservation_consistency()
 RETURNS TABLE(kind text, reservation_id uuid, product_title text, event_day date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    -- 확정됐는데 그 날짜가 열려 있음 (이중 예약 위험)
    select 'accepted_day_open'::text, r.id, r.product_title, r.event_day
      from public.product_reservations r
      join public.product_availability a on a.product_id = r.product_id and a.day = r.event_day
     where r.status = 'accepted' and a.state = 'open'
    union all
    -- 확정됐는데 일정 행이 없음
    select 'accepted_day_missing', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted'
       and not exists (select 1 from public.product_availability a where a.product_id = r.product_id and a.day = r.event_day)
    union all
    -- 같은 상품·날짜에 확정이 2건 이상 (인덱스로 막혀 있어 0건이어야 함)
    select 'double_accepted', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'accepted'
       and (select count(*) from public.product_reservations x where x.product_id = r.product_id and x.event_day = r.event_day and x.status = 'accepted') > 1
    union all
    -- 답이 없는 오래된 대기 요청 (행사일이 지났는데 requested)
    select 'stale_requested', r.id, r.product_title, r.event_day
      from public.product_reservations r
     where r.status = 'requested' and r.event_day < (now() at time zone 'Asia/Seoul')::date
    order by 4, 1;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_review_provider_application(p_id uuid, p_action text, p_note text)
 RETURNS application_status
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  a public.provider_applications;
  b public.provider_application_business;
  v_next public.application_status;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_event text;
  v_link text;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into a from public.provider_applications where id = p_id for update;
  if not found then
    raise exception '지원서를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  v_link := case when a.kind = 'business_change' then '/provider/business' else '/provider/apply' end;

  if p_action = 'start_review' and a.status = 'submitted' then
    v_next := 'reviewing';
    v_event := 'review_started';
  elsif p_action = 'request_revision' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '수정 요청 내용을 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'revision_requested';
    v_event := 'revision_requested';
  elsif p_action = 'reject' and a.status in ('submitted', 'reviewing') then
    if v_note is null or char_length(v_note) < 5 then
      raise exception '반려 사유를 5자 이상 입력하세요' using errcode = '22023';
    end if;
    v_next := 'rejected';
    v_event := 'rejected';
  elsif p_action = 'approve' and a.status in ('submitted', 'reviewing') then
    perform private.assert_business_ready(a.id, a.applicant_id);
    select * into b from public.provider_application_business where application_id = a.id;
    if b.check_result is null
       or coalesce((b.check_result ->> 'number_matches')::boolean, false) is not true
       or coalesce((b.check_result ->> 'name_matches')::boolean, false) is not true
       or coalesce((b.check_result ->> 'document_ok')::boolean, false) is not true
       or coalesce((b.check_result ->> 'business_status_ok')::boolean, false) is not true then
      raise exception '사업자 확인 항목 4개를 모두 확인해야 승인할 수 있어요' using errcode = '22023';
    end if;
    v_next := 'approved';
    v_event := case when a.kind = 'business_change' then 'change_approved' else 'approved' end;
  else
    raise exception '지금 상태(%)에서는 할 수 없는 작업입니다', a.status using errcode = '22023';
  end if;

  update public.provider_applications
     set status = v_next, review_note = coalesce(v_note, review_note), reviewed_by = auth.uid(), reviewed_at = now()
   where id = a.id;

  if v_next = 'approved' then
    if a.kind = 'new' then
      insert into public.provider_profiles (user_id, category_slug, display_name, headline, bio, regions, career,
                                            style_tags, instagram_handle, verification_level, status, reviewed_by, reviewed_at)
      values (a.applicant_id, a.category_slug, a.display_name, a.headline, a.bio, a.regions, a.career,
              a.style_tags, a.instagram_handle, 'listed', 'approved', auth.uid(), now());
      if a.portfolio_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'case', a.portfolio_url, '포트폴리오', 1);
      end if;
      if a.video_url is not null then
        insert into public.provider_portfolio_items (provider_id, kind, url, title, sort_order)
        values (a.applicant_id, 'video', a.video_url, '소개 영상', 2);
      end if;
    end if;
    begin
      insert into public.provider_business as t
        (user_id, business_type, business_number, legal_name, representative_name, business_address,
         business_region, business_item, document_path, source_application_id, verified_by, verified_at)
      values (a.applicant_id, b.business_type, b.business_number, b.legal_name, b.representative_name, b.business_address,
              b.business_region, b.business_item, b.document_path, a.id, auth.uid(), now())
      on conflict (user_id) do update set
        business_type = excluded.business_type, business_number = excluded.business_number,
        legal_name = excluded.legal_name, representative_name = excluded.representative_name,
        business_address = excluded.business_address, business_region = excluded.business_region,
        business_item = excluded.business_item, document_path = excluded.document_path,
        source_application_id = excluded.source_application_id, verified_by = excluded.verified_by, verified_at = excluded.verified_at;
    exception when unique_violation then
      raise exception '이미 등록된 사업자번호입니다. 중복 여부를 확인해 주세요' using errcode = '22023';
    end;
    if a.kind = 'new' then
      perform private.notify(a.applicant_id, 'provider.approved', '전문가 입점이 승인되었어요',
                             '사업자 확인이 끝났어요. 프로필과 포트폴리오를 다듬어 주세요.', '/provider');
    else
      perform private.notify(a.applicant_id, 'provider.business_changed', '사업자 정보 변경이 승인되었어요',
                             '이제 다시 판매할 수 있어요.', '/provider');
    end if;
  elsif v_next = 'revision_requested' then
    perform private.notify(a.applicant_id, 'provider.revision_requested', '입점 지원서 수정 요청이 있어요', v_note, v_link);
  elsif v_next = 'rejected' then
    perform private.notify(a.applicant_id, 'provider.rejected',
                           case when a.kind = 'business_change' then '사업자 정보 변경이 반려되었어요' else '입점 지원이 반려되었어요' end,
                           v_note, case when a.kind = 'business_change' then '/provider' else '/provider/apply' end);
  end if;

  insert into public.provider_verification_events (user_id, application_id, event, note, actor_id)
  values (a.applicant_id, a.id, v_event, v_note, auth.uid());
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'provider_application.' || p_action, 'provider_application', a.id,
          jsonb_build_object('status', a.status), jsonb_build_object('status', v_next), v_note);
  return v_next;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_provider_active(p_user_id uuid, p_active boolean, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  h record;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception '사유를 5자 이상 입력하세요' using errcode = '22023';
  end if;
  select pp.user_id, pp.status, pp.display_name, p.status as member_status
    into h
    from public.provider_profiles pp join public.profiles p on p.id = pp.user_id
   where pp.user_id = p_user_id
   for update of pp;
  if not found then
    raise exception '전문가를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  if p_active then
    if h.status <> 'suspended' then
      raise exception '활동 중지된 전문가만 다시 활성화할 수 있습니다' using errcode = '22023';
    end if;
    if h.member_status <> 'active' or h.display_name = '탈퇴한 전문가' then
      raise exception '탈퇴했거나 이용이 제한된 회원은 다시 활성화할 수 없습니다' using errcode = '22023';
    end if;
    update public.provider_profiles set status = 'approved' where user_id = p_user_id;
  else
    if h.status <> 'approved' then
      raise exception '승인된 전문가만 활동을 중지할 수 있습니다' using errcode = '22023';
    end if;
    update public.provider_profiles set status = 'suspended' where user_id = p_user_id;
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', case when p_active then 'provider.reactivate' else 'provider.deactivate' end,
          'provider', p_user_id, jsonb_build_object('status', h.status),
          jsonb_build_object('status', case when p_active then 'approved' else 'suspended' end), v_reason);
  perform private.notify(p_user_id,
    case when p_active then 'provider.reactivated' else 'provider.deactivated' end,
    case when p_active then '전문가 활동이 다시 시작되었어요' else '전문가 활동이 일시 중지되었어요' end,
    v_reason, case when p_active then '/provider' else '/me' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_set_provider_verification(p_user_id uuid, p_level text, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_before text;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if p_level not in ('listed', 'documents', 'portfolio') then
    raise exception '검증 수준을 확인해 주세요' using errcode = '22023';
  end if;
  if char_length(coalesce(v_reason, '')) < 5 then
    raise exception '확인한 내용(사유)을 5자 이상 입력하세요' using errcode = '22023';
  end if;
  select verification_level into v_before from public.provider_profiles where user_id = p_user_id for update;
  if not found then
    raise exception '전문가를 찾을 수 없습니다' using errcode = 'P0002';
  end if;
  update public.provider_profiles set verification_level = p_level where user_id = p_user_id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'provider.verification', 'provider', p_user_id,
          jsonb_build_object('level', v_before), jsonb_build_object('level', p_level), v_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.customer_cancel_reservation(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user for update;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status = 'accepted' then
    raise exception '확정된 예약의 취소는 아직 지원하지 않아요. 사업자에게 직접 문의해 주세요' using errcode = '22023';
  end if;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', responded_at = now() where id = r.id;
  perform private.notify(r.provider_id, 'reservation.cancelled', '예약 요청이 취소되었어요',
                         '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.cancel', 'product_reservation', r.id, jsonb_build_object('status', 'requested'), jsonb_build_object('status', 'cancelled'));
end;
$function$;

CREATE OR REPLACE FUNCTION public.customer_request_reservation(p_slug text, p_day date, p_option_names text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  v_names text[];
  v_options jsonb;
  p public.products;
  v public.product_versions;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then
    raise exception '이용할 수 없는 계정이에요' using errcode = '42501';
  end if;
  select * into p from public.products where slug = p_slug;
  if not found or not private.product_is_public(p.id) then
    raise exception '예약을 요청할 수 없는 상품이에요' using errcode = 'P0002';
  end if;
  if p.provider_id = v_user then raise exception '내 상품에는 예약을 요청할 수 없어요' using errcode = '22023'; end if;
  if p_day is null or p_day < v_today or p_day > v_today + 365 then
    raise exception '오늘부터 1년 안의 날짜를 골라 주세요' using errcode = '22023';
  end if;
  if not exists (select 1 from public.product_availability where product_id = p.id and day = p_day and state = 'open') then
    raise exception '사업자가 열어 둔 날짜만 요청할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then raise exception '요청 내용은 1000자까지 적을 수 있어요' using errcode = '22023'; end if;
  if (select count(*) from public.product_reservations where customer_id = v_user and status = 'requested') >= 10 then
    raise exception '응답을 기다리는 요청은 최대 10개까지예요' using errcode = '22023';
  end if;

  select * into v from public.product_versions where id = p.published_version_id;
  select coalesce(array_agg(distinct btrim(n)), '{}') into v_names from unnest(coalesce(p_option_names, '{}')) n where n is not null and btrim(n) <> '';
  if cardinality(v_names) > 10 then raise exception '옵션은 최대 10개까지 고를 수 있어요' using errcode = '22023'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price) order by o.position), '[]'::jsonb)
    into v_options
    from public.product_version_options o where o.version_id = v.id and o.name = any (v_names);
  if jsonb_array_length(v_options) <> cardinality(v_names) then
    raise exception '고른 옵션이 상품에 없어요. 화면을 새로고침해 주세요' using errcode = '22023';
  end if;

  begin
    insert into public.product_reservations (product_id, version_id, provider_id, customer_id, event_day, product_title, starting_price, selected_options, customer_note)
    values (p.id, v.id, p.provider_id, v_user, p_day, v.title, v.starting_price, v_options, v_note)
    returning id into v_id;
  exception when unique_violation then
    raise exception '같은 날짜로 이미 요청했어요' using errcode = '22023';
  end;

  perform private.notify(p.provider_id, 'reservation.requested', '새 예약 요청이 도착했어요',
                         '"' || left(v.title, 40) || '" ' || to_char(p_day, 'YYYY-MM-DD') || ' 요청', '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'reservation.request', 'product_reservation', v_id, jsonb_build_object('product_id', p.id, 'event_day', p_day));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.customer_request_reservation_change(p_reservation_id uuid, p_kind text, p_new_day date DEFAULT NULL::date, p_reason text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('cancel', 'reschedule') then raise exception '취소 또는 날짜 변경만 요청할 수 있어요' using errcode = '22023'; end if;
  if char_length(v_reason) > 500 then raise exception '사유는 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and customer_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소·변경을 요청할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소·변경할 수 없어요' using errcode = '22023'; end if;
  if p_kind = 'reschedule' then
    if p_new_day is null or p_new_day <= v_today or p_new_day > v_today + 365 then raise exception '변경할 날짜를 오늘 이후 1년 안에서 골라 주세요' using errcode = '22023'; end if;
    if p_new_day = r.event_day then raise exception '지금과 같은 날짜예요' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_availability where product_id = r.product_id and day = p_new_day and state = 'open') then
      raise exception '그 날짜는 예약을 받지 않아요' using errcode = '22023';
    end if;
  end if;
  begin
    insert into public.reservation_change_requests (reservation_id, requested_by, kind, new_day, reason)
    values (r.id, v_user, p_kind, case when p_kind = 'reschedule' then p_new_day end, nullif(v_reason, '')) returning id into v_id;
  exception when unique_violation then
    raise exception '이미 처리 중인 요청이 있어요' using errcode = '22023';
  end;
  perform private.notify(r.provider_id, 'reservation.change_requested',
    case p_kind when 'cancel' then '예약 취소 요청이 왔어요' else '예약 날짜 변경 요청이 왔어요' end,
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'reservation.change_request', 'product_reservation', r.id,
          jsonb_build_object('kind', p_kind, 'new_day', p_new_day));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.customer_test_pay_reservation(p_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_amount bigint;
  v_payment uuid;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not public.test_payments_enabled() then
    raise exception '아직 결제를 받을 수 없어요. 전문가가 예약을 수락하면 확정돼요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  perform 1 from public.products where id = r.product_id for update; -- 같은 날짜 동시 결제가 겹치지 않게 상품 단위로 순서를 세운다
  select * into r from public.product_reservations where id = p_id for update;
  if r.status not in ('requested', 'accepted') then raise exception '결제할 수 없는 예약이에요' using errcode = '22023'; end if;
  if r.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '지난 예약은 결제할 수 없어요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_payments where reservation_id = r.id) then raise exception '이미 결제한 예약이에요' using errcode = '22023'; end if;
  if exists (select 1 from public.reservation_quotes where reservation_id = r.id and status = 'proposed') then
    raise exception '전문가가 제안한 금액에 먼저 답해 주세요' using errcode = '22023';
  end if;
  v_amount := private.reservation_amount(r.id);
  if v_amount is null or v_amount < 1 or v_amount > 1000000000 then raise exception '결제 금액이 정해지지 않았어요' using errcode = '22023'; end if;
  if r.status = 'requested' then perform private.confirm_reservation(r.id, ''); end if;
  insert into public.reservation_payments (reservation_id, amount) values (r.id, v_amount) returning id into v_payment;
  insert into public.reservation_payment_events (payment_id, event, amount, actor_id, note) values (v_payment, 'approved', v_amount, v_user, '테스트 결제');
  perform private.notify(r.provider_id, 'payment.approved', '[테스트] 결제된 예약이 있어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'payment.test_approve', 'product_reservation', r.id, jsonb_build_object('amount', v_amount));
  return v_payment;
end;
$function$;

CREATE OR REPLACE FUNCTION public.my_event_plans(p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', e.id, 'event_type_name', t.name, 'event_type_slug', e.event_type_slug, 'event_day', e.event_day, 'region', e.region, 'venue', e.venue, 'budget', e.budget,
      'styles', to_jsonb(e.styles), 'note', e.note, 'status', e.status, 'created_at', e.created_at, 'category_slugs', to_jsonb(e.categories),
      'categories', (select jsonb_agg(c.name order by c.sort_order) from public.provider_categories c where c.slug = any (e.categories)),
      'items', (select coalesce(jsonb_agg(jsonb_build_object(
           'slug', p.slug, 'title', v.title, 'provider_name', pp.display_name, 'provider_slug', pp.slug, 'category_name', c.name, 'options', s.value -> 'options',
           'price', v.starting_price + coalesce((select sum(o.extra_price) from public.product_version_options o where o.version_id = v.id
                                                  and o.name in (select jsonb_array_elements_text(s.value -> 'options'))), 0),
           'cover_path', (select f.storage_path from public.product_version_photos f where f.version_id = v.id order by f.position limit 1),
           'open', private.product_is_public(p.id) and exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = e.event_day and a.state = 'open'),
           'response', n.response, 'response_note', n.note) order by s.ordinality), '[]'::jsonb)
         from jsonb_array_elements(e.selection) with ordinality s
         join public.products p on p.slug = s.value ->> 'slug'
         join public.product_versions v on v.id = p.published_version_id
         join public.provider_profiles pp on pp.user_id = p.provider_id
         join public.provider_categories c on c.slug = p.category_slug
         left join public.event_plan_invites n on n.plan_id = e.id and n.product_id = p.id),
      'responses', (select coalesce(jsonb_agg(jsonb_build_object('product_slug', p.slug, 'product_title', v.title, 'provider_name', pp.display_name, 'response', n.response, 'note', n.note)
           order by n.responded_at nulls last, pp.display_name), '[]'::jsonb)
         from public.event_plan_invites n join public.products p on p.id = n.product_id
         join public.product_versions v on v.id = p.published_version_id
         join public.provider_profiles pp on pp.user_id = n.provider_id where n.plan_id = e.id)
    ) order by e.created_at desc), '[]'::jsonb)
    from (select * from public.event_plans where customer_id = auth.uid() and (p_id is null or id = p_id) order by created_at desc limit 50) e
    join public.event_types t on t.slug = e.event_type_slug
$function$;

CREATE OR REPLACE FUNCTION private.check_plan_selection(p_items jsonb, p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  it jsonb;
  c record;
  v_out jsonb := '[]'::jsonb;
  v_covered text[] := '{}'::text[];
  v_names text[];
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 5 then
    raise exception '전문가 상품을 1~5개 골라 주세요' using errcode = '22023';
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    select x.* into c from private.plan_candidates(p_event_type, p_day, p_region, p_categories, p_styles) x where x.slug = it ->> 'slug';
    if not found then raise exception '고른 상품 중 조건에 맞지 않거나 예약이 마감된 상품이 있어요. 다시 구성해 주세요' using errcode = '22023'; end if;
    if c.covers && v_covered then raise exception '같은 분야의 상품이 겹쳐요. 분야마다 하나만 골라 주세요' using errcode = '22023'; end if;
    v_covered := v_covered || c.covers;
    if jsonb_typeof(it -> 'options') = 'array' then
      select coalesce(array_agg(distinct o), '{}') into v_names from jsonb_array_elements_text(it -> 'options') o;
    else v_names := '{}'; end if;
    if (select count(*) from public.product_version_options o where o.version_id = c.version_id and o.name = any (v_names)) <> cardinality(v_names) then
      raise exception '고른 옵션이 상품에 없어요. 다시 골라 주세요' using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('slug', c.slug, 'options', to_jsonb(v_names)));
  end loop;
  return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION private.confirm_reservation(p_id uuid, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := p_note;
  r public.product_reservations;
  p public.products;
  o record;
begin
  select * into r from public.product_reservations where id = p_id;
  select * into p from public.products where id = r.product_id;
    if p.status <> 'active' then raise exception '판매가 중지되었거나 보관한 상품은 수락할 수 없어요' using errcode = '22023'; end if;
    if r.event_day < v_today then raise exception '지난 날짜의 요청은 수락할 수 없어요' using errcode = '22023'; end if;
    if not exists (select 1 from public.product_availability where product_id = r.product_id and day = r.event_day and state = 'open') then
      raise exception '이 날짜는 더 이상 열려 있지 않아요. 날짜를 다시 열고 수락해 주세요' using errcode = '22023';
    end if;
    begin
      update public.product_reservations set status = 'accepted', provider_note = v_note, responded_at = now() where id = r.id;
    exception when unique_violation then
      raise exception '이미 예약이 확정된 날짜예요' using errcode = '22023';
    end;
    update public.product_availability set state = 'closed' where product_id = r.product_id and day = r.event_day;
    -- 같은 날짜의 다른 대기 요청은 자동 거절
    for o in
      select id, customer_id from public.product_reservations
       where product_id = r.product_id and event_day = r.event_day and status = 'requested' and id <> r.id
       order by requested_at for update
    loop
      update public.product_reservations set status = 'declined', provider_note = '같은 날 다른 예약이 확정되었어요', responded_at = now() where id = o.id;
      perform private.notify(o.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                             '"' || left(r.product_title, 40) || '" — 같은 날 다른 예약이 확정되었어요.', '/me/reservations');
    end loop;
    perform private.notify(r.customer_id, 'reservation.accepted', '예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
    -- 팀 상품이면 수락한 구성원에게도 일정을 알린다
    perform private.notify(t.member_id, 'team.reservation', '팀 상품 예약이 확정되었어요',
                           '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/team')
       from public.product_team_members t where t.product_id = r.product_id and t.status = 'accepted';
end;
$function$;

CREATE OR REPLACE FUNCTION private.expire_stale_reservations()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
  v_count integer := 0;
begin
  for r in
    select id, customer_id, product_title from public.product_reservations
     where status = 'requested' and (event_day < v_today or requested_at < now() - interval '7 days')
     order by requested_at
     for update skip locked
  loop
    update public.product_reservations
       set status = 'declined', provider_note = '응답 기간이 지나 자동으로 마감되었어요', responded_at = now()
     where id = r.id;
    perform private.notify(r.customer_id, 'reservation.expired', '예약 요청이 마감되었어요',
      '"' || left(r.product_title, 40) || '" — 사업자 응답이 없어 자동으로 마감되었어요. 다른 날짜나 상품으로 다시 요청해 보세요.', '/me/reservations');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION private.guard_product()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if new.provider_id <> old.provider_id or new.category_slug <> old.category_slug then
    raise exception '상품의 사업자와 분야는 바꿀 수 없습니다' using errcode = '22023';
  end if;
  if new.published_version_id is distinct from old.published_version_id then
    if new.published_version_id is null then
      raise exception '공개 버전 지정은 해제할 수 없습니다' using errcode = '22023';
    end if;
    if not exists (select 1 from public.product_versions
                    where id = new.published_version_id and product_id = new.id and status = 'approved') then
      raise exception '승인된 버전만 공개 버전으로 지정할 수 있습니다' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.guard_product_reservation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION private.notify_customer_on_review_reply()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.provider_reply is not null and old.provider_reply is null then
    perform private.notify(new.customer_id, 'review.replied', '내 후기에 사업자가 답글을 남겼어요', left(new.provider_reply, 100), '/me/reservations');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.notify_customers_on_provider_suspended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record;
begin
  if new.status = 'suspended' and old.status is distinct from 'suspended' then
    for r in
      select distinct customer_id, product_title, event_day from public.product_reservations
       where provider_id = new.user_id and status = 'accepted' and event_day >= (now() at time zone 'Asia/Seoul')::date
    loop
      perform private.notify(r.customer_id, 'reservation.provider_suspended', '예약한 사업자의 활동이 중지되었어요',
        '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — 운영팀이 예약을 확인하고 안내드려요.', '/me/reservations');
    end loop;
    perform private.notify_admins('admin.provider_suspended_with_reservations', '활동 중지된 사업자의 확정 예약을 확인해 주세요',
      new.display_name, '/admin/reservations?status=accepted');
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.on_member_withdrawn_provider()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.provider_applications set
      display_name = '', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      portfolio_url = null, video_url = null, instagram_handle = null, service_intro = '',
      status = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then 'rejected'::public.application_status else status end,
      review_note = case when status in ('draft', 'submitted', 'reviewing', 'revision_requested') then '회원 탈퇴' else review_note end
    where applicant_id = new.id;
    delete from public.provider_application_business
     where application_id in (select id from public.provider_applications where applicant_id = new.id);
    delete from public.provider_business where user_id = new.id;
    delete from public.provider_portfolio_items where provider_id = new.id;
    update public.provider_profiles set
      display_name = '탈퇴한 전문가', headline = '', bio = '', career = '', regions = '{}', style_tags = '{}',
      instagram_handle = null, status = 'suspended'
    where user_id = new.id;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.on_member_withdrawn_reservations()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  r record;
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.product_reservations set status = 'cancelled', responded_at = now()
     where customer_id = new.id and status = 'requested';
    update public.product_reservations set status = 'declined', provider_note = '사업자가 탈퇴했어요', responded_at = now()
     where provider_id = new.id and status = 'requested';
    -- 앞으로 있을 확정 예약: 취소하고 상대방에게 알린다
    for r in
      select id, product_id, customer_id, provider_id, product_title, event_day from public.product_reservations
       where status = 'accepted' and event_day >= v_today and (customer_id = new.id or provider_id = new.id)
       order by event_day
       for update
    loop
      update public.product_reservations
         set status = 'cancelled', responded_at = now(),
             provider_note = case when r.provider_id = new.id then '사업자가 탈퇴해 예약이 취소되었어요' else provider_note end
       where id = r.id;
      update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
      update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
      insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
      on conflict (product_id, day) do update set state = 'open';
      if r.customer_id = new.id then
        perform private.notify(r.provider_id, 'reservation.cancelled_by_withdrawal', '고객이 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/provider/reservations');
      else
        perform private.notify(r.customer_id, 'reservation.cancelled_by_withdrawal', '사업자가 탈퇴해 예약이 취소되었어요',
          '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD'), '/me/reservations');
      end if;
    end loop;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS TABLE(product_id uuid, provider_id uuid, slug text, covers text[], version_id uuid, starting_price integer, style_hits integer, review_count bigint, rating_avg numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select z.product_id, z.provider_id, z.slug, z.covers, z.version_id, z.starting_price, z.style_hits, z.cnt, z.avg from (
    select x.*, row_number() over (partition by x.category_slug order by x.style_hits desc, x.avg desc nulls last, x.starting_price, x.product_id) as rn from (
      select p.id as product_id, p.provider_id, p.slug, p.category_slug, private.product_covers(p.id) as covers, v.id as version_id, v.starting_price, rv.cnt, rv.avg,
             (select count(*)::integer from unnest(coalesce(p_styles, '{}')) s
               where char_length(btrim(s)) >= 2
                 and (exists (select 1 from unnest(pp.style_tags) t where t ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')
                      or (v.title || ' ' || v.summary || ' ' || v.description || ' ' || pp.headline || ' ' || pp.bio)
                         ilike '%' || replace(replace(replace(btrim(s), '\', '\\'), '%', '\%'), '_', '\_') || '%')) as style_hits
        from public.products p
        join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
        join public.provider_profiles pp on pp.user_id = p.provider_id
        left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r where r.product_id = p.id and not r.is_hidden) rv on true
       where p.status = 'active' and private.provider_is_listable(p.provider_id)
         and p.category_slug = any (p_categories)
         and (p_region = any (v.regions) or '전국' = any (v.regions))
         and (v.event_type_slug is null or v.event_type_slug = p_event_type)
         and v.starting_price is not null
         and p_day >= (now() at time zone 'Asia/Seoul')::date
         and exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = p_day and a.state = 'open')
    ) x where x.covers <@ p_categories
  ) z where z.rn <= 12
$function$;

CREATE OR REPLACE FUNCTION public.provider_cancel_reservation(p_reservation_id uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_reason text := btrim(coalesce(p_reason, ''));
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reason) < 5 or char_length(v_reason) > 500 then raise exception '취소 사유를 5자 이상 500자 이하로 적어 주세요' using errcode = '22023'; end if;
  select * into r from public.product_reservations where id = p_reservation_id and provider_id = v_user for update;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약만 취소할 수 있어요' using errcode = '22023'; end if;
  if r.event_day < v_today then raise exception '지난 예약은 취소할 수 없어요' using errcode = '22023'; end if;
  update public.product_reservations set status = 'cancelled', provider_note = v_reason, responded_at = now() where id = r.id;
  -- 처리 중이던 변경 요청·금액 제안은 정리
  update public.reservation_change_requests set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'pending';
  update public.reservation_quotes set status = 'withdrawn', responded_at = now() where reservation_id = r.id and status = 'proposed';
  insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
  on conflict (product_id, day) do update set state = 'open';
  perform private.notify(r.customer_id, 'reservation.provider_cancelled', '사업자가 예약을 취소했어요',
    '"' || left(r.product_title, 40) || '" ' || to_char(r.event_day, 'YYYY-MM-DD') || ' — ' || left(v_reason, 100), '/me/reservations');
  perform private.notify_admins('admin.provider_cancelled', '사업자가 확정 예약을 취소했어요', left(r.product_title, 60), '/admin/reservations?status=cancelled');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (v_user, 'member', 'reservation.provider_cancel', 'product_reservation', r.id,
          jsonb_build_object('status', 'accepted'), jsonb_build_object('status', 'cancelled', 'event_day', r.event_day), v_reason);
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_create_product()
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_category text;
  v_product uuid;
begin
  if v_user is null or not private.can_sell(v_user) then
    raise exception 'forbidden: 사업자 확인이 끝난 전문가만 상품을 만들 수 있습니다' using errcode = '42501';
  end if;
  if (select count(*) from public.products where provider_id = v_user and status <> 'archived') >= 20 then
    raise exception '진행 중인 상품은 최대 20개까지 만들 수 있어요. 안 쓰는 상품은 보관해 주세요' using errcode = '22023';
  end if;
  select category_slug into v_category from public.provider_profiles where user_id = v_user;
  insert into public.products (provider_id, category_slug) values (v_user, v_category) returning id into v_product;
  insert into public.product_versions (product_id, version_no) values (v_product, 1);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product.create', 'product', v_product, jsonb_build_object('category', v_category));
  return v_product;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_invite_team_member(p_product_id uuid, p_provider_slug text, p_role_note text DEFAULT ''::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_title text;
  m public.provider_profiles;
  me public.provider_profiles;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  perform 1 from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if char_length(btrim(coalesce(p_role_note, ''))) > 60 then raise exception '맡는 일은 60자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into m from public.provider_profiles where slug = btrim(coalesce(p_provider_slug, ''));
  if not found or not private.provider_is_listable(m.user_id) then
    raise exception '활동 중인 전문가를 찾을 수 없어요. 프로필 주소를 확인해 주세요' using errcode = 'P0002';
  end if;
  if m.user_id = v_user then raise exception '본인은 초대할 수 없어요' using errcode = '22023'; end if;
  if (select count(*) from public.product_team_members where product_id = p_product_id and status in ('invited', 'accepted') and member_id <> m.user_id) >= 4 then
    raise exception '팀 구성원은 최대 4명까지 초대할 수 있어요' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_team_members where product_id = p_product_id and member_id = m.user_id and status in ('invited', 'accepted')) then
    raise exception '이미 초대한 전문가예요' using errcode = '22023';
  end if;
  insert into public.product_team_members (product_id, member_id, role_note) values (p_product_id, m.user_id, btrim(coalesce(p_role_note, '')))
  on conflict (product_id, member_id) do update set status = 'invited', role_note = excluded.role_note
  returning id into v_id;
  select * into me from public.provider_profiles where user_id = v_user;
  select title into v_title from public.product_versions where product_id = p_product_id and title <> '' order by version_no desc limit 1;
  perform private.notify(m.user_id, 'team.invited', '팀 상품에 초대받았어요', me.display_name || '님의 "' || left(coalesce(v_title, '새 상품'), 40) || '"', '/provider/team');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'team.invite', 'product', p_product_id, jsonb_build_object('member_id', m.user_id));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_respond_event_invite(p_id uuid, p_response text, p_note text DEFAULT ''::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  n public.event_plan_invites;
  e public.event_plans;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_response is null or p_response not in ('available', 'unavailable', 'consult') then raise exception '참여 여부를 골라 주세요' using errcode = '22023'; end if;
  if char_length(v_note) > 300 then raise exception '메모는 300자까지 적을 수 있어요' using errcode = '22023'; end if;
  select * into n from public.event_plan_invites where id = p_id and provider_id = v_user for update;
  if not found then raise exception '행사를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into e from public.event_plans where id = n.plan_id;
  if e.status <> 'open' or e.event_day < (now() at time zone 'Asia/Seoul')::date then raise exception '이미 마감된 행사예요' using errcode = '22023'; end if;
  if p_response = 'consult' and v_note = '' then raise exception '어떤 상담이 필요한지 적어 주세요' using errcode = '22023'; end if;
  if v_note ~ '[0-9][0-9,]*\s*(만\s*)?원' or v_note ~ '[0-9]+\s*만' then
    raise exception '여기서는 가격을 제안할 수 없어요. 가격은 등록한 상품 가격이 기준이에요' using errcode = '22023';
  end if;
  if v_note ~ '01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}' then raise exception '연락처는 예약이 확정된 뒤 나눌 수 있어요' using errcode = '22023'; end if;
  update public.event_plan_invites set response = p_response, note = v_note, responded_at = now() where id = n.id;
  if n.response is distinct from p_response then
    perform private.notify(e.customer_id, 'event_plan.responded', '전문가가 참여 여부를 알려 왔어요',
      (select display_name from public.provider_profiles where user_id = v_user) || ' · ' || case p_response when 'available' then '참여 가능' when 'unavailable' then '참여 불가' else '추가 상담 필요' end,
      '/me/plans/' || e.id::text);
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_respond_reservation(p_id uuid, p_action text, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_note text := btrim(coalesce(p_note, ''));
  v_to text;
  r public.product_reservations;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('accept', 'decline') then
    raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023';
  end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;

  select * into r from public.product_reservations where id = p_id and provider_id = v_user;
  if not found then raise exception '예약 요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  -- 상품 단위로 직렬화: 같은 날짜의 동시 수락이 겹치지 않게 한다
  perform 1 from public.products where id = r.product_id for update;
  select * into r from public.product_reservations where id = p_id for update;
  if r.status <> 'requested' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;

  if p_action = 'accept' then
    perform private.confirm_reservation(r.id, v_note);
    v_to := 'accepted';
  else
    update public.product_reservations set status = 'declined', provider_note = v_note, responded_at = now() where id = r.id;
    v_to := 'declined';
    perform private.notify(r.customer_id, 'reservation.declined', '예약 요청이 거절되었어요',
                           '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.' || p_action, 'product_reservation', r.id,
          jsonb_build_object('status', 'requested'), jsonb_build_object('status', v_to, 'event_day', r.event_day));
  return v_to;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_respond_reservation_change(p_request_id uuid, p_action text, p_note text DEFAULT ''::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_note text := btrim(coalesce(p_note, ''));
  c public.reservation_change_requests;
  r public.product_reservations;
  p public.products;
  v_to text;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_action is null or p_action not in ('approve', 'reject') then raise exception '승인 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '메모는 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  select c0.* into c from public.reservation_change_requests c0
    join public.product_reservations r0 on r0.id = c0.reservation_id
   where c0.id = p_request_id and r0.provider_id = v_user;
  if not found then raise exception '요청을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into r from public.product_reservations where id = c.reservation_id;
  select * into p from public.products where id = r.product_id for update;
  select * into c from public.reservation_change_requests where id = c.id for update;
  select * into r from public.product_reservations where id = r.id for update;
  if c.status <> 'pending' then raise exception '이미 처리된 요청이에요' using errcode = '22023'; end if;

  if p_action = 'reject' then
    update public.reservation_change_requests set status = 'rejected', response_note = nullif(v_note, ''), responded_at = now() where id = c.id;
    v_to := 'rejected';
  else
    if r.status <> 'accepted' then raise exception '확정 상태가 아닌 예약이에요' using errcode = '22023'; end if;
    if c.kind = 'cancel' then
      update public.product_reservations set status = 'cancelled', provider_note = coalesce(nullif(v_note, ''), provider_note), responded_at = now() where id = r.id;
      -- 날짜를 다시 열어 다른 고객이 요청할 수 있게 한다 (지난 날짜는 그대로)
      if r.event_day >= v_today then
        insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
        on conflict (product_id, day) do update set state = 'open';
      end if;
    else
      if r.event_day < v_today or c.new_day <= v_today then raise exception '지난 날짜는 바꿀 수 없어요' using errcode = '22023'; end if;
      if p.status <> 'active' then raise exception '판매가 중지된 상품은 날짜를 바꿀 수 없어요' using errcode = '22023'; end if;
      if not exists (select 1 from public.product_availability where product_id = r.product_id and day = c.new_day and state = 'open') then
        raise exception '변경하려는 날짜가 열려 있지 않아요. 날짜를 열고 승인해 주세요' using errcode = '22023';
      end if;
      perform set_config('app.reservation_reschedule', 'on', true);
      begin
        update public.product_reservations set event_day = c.new_day where id = r.id;
      exception when unique_violation then
        perform set_config('app.reservation_reschedule', 'off', true);
        raise exception '변경하려는 날짜에 이미 확정된 예약이 있어요' using errcode = '22023';
      end;
      perform set_config('app.reservation_reschedule', 'off', true);
      update public.product_availability set state = 'closed' where product_id = r.product_id and day = c.new_day;
      if r.event_day >= v_today then
        insert into public.product_availability (product_id, day, state) values (r.product_id, r.event_day, 'open')
        on conflict (product_id, day) do update set state = 'open';
      end if;
    end if;
    update public.reservation_change_requests set status = 'approved', response_note = nullif(v_note, ''), responded_at = now() where id = c.id;
    v_to := 'approved';
  end if;

  perform private.notify(c.requested_by, 'reservation.change_' || v_to,
    case when v_to = 'approved' then '요청이 승인되었어요' else '요청이 거절되었어요' end,
    '"' || left(r.product_title, 40) || '"' || case when v_note <> '' then ' — ' || left(v_note, 100) else '' end, '/me/reservations');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'reservation.change_' || v_to, 'product_reservation', r.id,
          jsonb_build_object('kind', c.kind, 'event_day', r.event_day), jsonb_build_object('status', v_to, 'new_day', c.new_day));
  return v_to;
end;
$function$;

CREATE OR REPLACE FUNCTION public.provider_respond_team_invite(p_id uuid, p_accept boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  t public.product_team_members;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into t from public.product_team_members where id = p_id and member_id = v_user for update;
  if not found then raise exception '초대를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if t.status <> 'invited' then raise exception '이미 처리된 초대예요' using errcode = '22023'; end if;
  if p_accept is null then raise exception '수락 또는 거절만 할 수 있어요' using errcode = '22023'; end if;
  if p_accept and not private.provider_is_listable(v_user) then
    raise exception '사업자 확인이 끝난 활동 중인 전문가만 수락할 수 있어요' using errcode = '42501';
  end if;
  update public.product_team_members set status = case when p_accept then 'accepted' else 'declined' end where id = t.id;
  perform private.notify((select provider_id from public.products where id = t.product_id), 'team.' || case when p_accept then 'accepted' else 'declined' end,
    case when p_accept then '팀 상품 초대를 수락했어요' else '팀 상품 초대를 거절했어요' end,
    (select display_name from public.provider_profiles where user_id = v_user), '/provider/products/' || t.product_id::text);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'team.respond', 'product', t.product_id, jsonb_build_object('accepted', p_accept));
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_list_products_open_on(p_day date, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 30)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, starting_price integer, cover_path text, provider_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.starting_price, ph.storage_path, pp.display_name
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p_day is not null
     and p_day >= (now() at time zone 'Asia/Seoul')::date
     and p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = p_day and a.state = 'open')
     and (p_category is null or p.category_slug = p_category)
   order by p.category_slug, v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
$function$;

CREATE OR REPLACE FUNCTION public.public_product_open_days(p_slug text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date)
 RETURNS TABLE(day date)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select a.day
    from public.products p
    join public.product_availability a on a.product_id = p.id and a.state = 'open'
   where p.slug = p_slug and private.product_is_public(p.id)
     and a.day >= greatest(coalesce(p_from, (now() at time zone 'Asia/Seoul')::date), (now() at time zone 'Asia/Seoul')::date)
     and a.day <= least(coalesce(p_to, (now() at time zone 'Asia/Seoul')::date + 365), (now() at time zone 'Asia/Seoul')::date + 365)
   order by a.day
   limit 400
$function$;

CREATE OR REPLACE FUNCTION public.public_search_products(p_query text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0, p_min_price integer DEFAULT NULL::integer, p_max_price integer DEFAULT NULL::integer, p_day date DEFAULT NULL::date, p_min_rating numeric DEFAULT NULL::numeric)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, event_type_slug text, event_type_name text, regions text[], starting_price integer, cover_path text, provider_slug text, provider_name text, published_at timestamp with time zone, price_type text, review_count integer, rating_avg numeric, booking_count integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at, v.price_type, rv.cnt::integer, rv.avg, bk.cnt::integer
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
    left join lateral (select count(*) as cnt, round(avg(r.rating), 1) as avg from public.product_reviews r
                        where r.product_id = p.id and not r.is_hidden) rv on true
    left join lateral (select count(*) as cnt from public.product_reservations b
                        where b.product_id = p.id and b.status = 'accepted') bk on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions) or '전국' = any (v.regions))
     and (p_min_price is null or v.starting_price >= p_min_price)
     and (p_max_price is null or v.starting_price <= p_max_price)
     and (p_min_rating is null or rv.avg >= p_min_rating)
     and (p_day is null or exists (select 1 from public.product_availability a where a.product_id = p.id and a.day = p_day
                                      and a.state = 'open' and a.day >= (now() at time zone 'Asia/Seoul')::date))
     and (nullif(btrim(p_query), '') is null
          or v.title ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or v.summary ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%'
          or pp.display_name ilike '%' || replace(replace(replace(left(btrim(p_query), 40), '\', '\\'), '%', '\%'), '_', '\_') || '%')
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            case when p_sort = 'rating' then rv.avg end desc nulls last,
            case when p_sort = 'popular' then bk.cnt end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$function$;

CREATE OR REPLACE FUNCTION public.save_provider_application(p_category text, p_display_name text, p_headline text, p_bio text, p_career text, p_regions text[], p_style_tags text[], p_portfolio_url text, p_video_url text, p_instagram text, p_service_intro text, p_consent boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  a record;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from public.provider_profiles where user_id = v_user) then
    raise exception '이미 입점한 전문가입니다' using errcode = '22023';
  end if;
  if p_category is not null and not exists (
       select 1 from public.provider_categories where slug = p_category and is_active) then
    raise exception '지원 분야를 확인해 주세요' using errcode = '22023';
  end if;
  select id, status into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  if found and a.status not in ('draft', 'revision_requested') then
    raise exception '제출한 지원서는 심사 중에는 고칠 수 없습니다' using errcode = '22023';
  end if;
  if not found then
    insert into public.provider_applications (applicant_id) values (v_user) returning id into v_id;
  else
    v_id := a.id;
  end if;

  update public.provider_applications set
    category_slug = nullif(btrim(coalesce(p_category, '')), ''),
    display_name = btrim(coalesce(p_display_name, '')),
    headline = btrim(coalesce(p_headline, '')),
    bio = btrim(coalesce(p_bio, '')),
    career = btrim(coalesce(p_career, '')),
    regions = coalesce(p_regions, '{}'),
    style_tags = coalesce(p_style_tags, '{}'),
    portfolio_url = nullif(btrim(coalesce(p_portfolio_url, '')), ''),
    video_url = nullif(btrim(coalesce(p_video_url, '')), ''),
    instagram_handle = nullif(btrim(coalesce(p_instagram, '')), ''),
    service_intro = btrim(coalesce(p_service_intro, '')),
    consented_at = case when coalesce(p_consent, false) then coalesce(consented_at, now()) else null end
  where id = v_id;
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.submit_provider_business_change(p_type text, p_number text, p_legal_name text, p_representative text, p_address text, p_region text, p_item text, p_document_path text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  prof public.provider_profiles;
  a record;
  v_id uuid;
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  select * into prof from public.provider_profiles where user_id = v_user and status = 'approved';
  if not found then
    raise exception '승인된 전문가만 사업자 정보 변경을 신청할 수 있습니다' using errcode = '42501';
  end if;
  select id, kind, status into a from public.provider_applications
   where applicant_id = v_user and status in ('draft', 'submitted', 'reviewing', 'revision_requested') for update;
  if found and not (a.kind = 'business_change' and a.status = 'revision_requested') then
    raise exception '진행 중인 신청이 있어요. 결과가 나온 뒤에 다시 신청해 주세요' using errcode = '22023';
  end if;
  if found then
    v_id := a.id;
  else
    insert into public.provider_applications
      (applicant_id, kind, status, category_slug, display_name, headline, bio, career, regions, style_tags,
       instagram_handle, consented_at, submitted_at)
    values (v_user, 'business_change', 'draft', prof.category_slug, prof.display_name, prof.headline, prof.bio,
            prof.career, prof.regions, prof.style_tags, prof.instagram_handle, now(), null)
    returning id into v_id;
  end if;
  perform private.write_application_business(v_id, v_user, p_type, p_number, p_legal_name, p_representative,
                                             p_address, p_region, p_item, p_document_path);
  perform private.assert_business_ready(v_id, v_user);
  update public.provider_applications set status = 'submitted', submitted_at = now() where id = v_id;
  insert into public.provider_verification_events (user_id, application_id, event, actor_id)
  values (v_user, v_id, 'change_submitted', v_user);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider_application.business_change', 'provider_application', v_id,
          null, jsonb_build_object('status', 'submitted'));
  return v_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.update_my_provider_profile(p_headline text, p_bio text, p_career text, p_regions text[], p_style_tags text[], p_instagram text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_user uuid := auth.uid();
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  update public.provider_profiles set
    headline = btrim(coalesce(p_headline, '')),
    bio = btrim(coalesce(p_bio, '')),
    career = btrim(coalesce(p_career, '')),
    regions = coalesce(p_regions, '{}'),
    style_tags = coalesce(p_style_tags, '{}'),
    instagram_handle = nullif(btrim(coalesce(p_instagram, '')), ''),
    last_active_at = now()
  where user_id = v_user and status = 'approved';
  if not found then
    raise exception '승인된 전문가만 프로필을 고칠 수 있습니다' using errcode = '42501';
  end if;
end;
$function$;
