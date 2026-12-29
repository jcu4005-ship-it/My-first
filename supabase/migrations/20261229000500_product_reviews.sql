-- 상품 후기 + 사업자 신뢰도 요약
-- 신규 테이블 1개 + 신규 함수만 추가한다. 기존 모임 후기(reviews)는 변경하지 않는다.
-- 후기 조건: 확정(accepted)된 예약이고 행사일이 지난 뒤, 예약한 고객 본인이 예약 1건당 1개만 쓴다.
-- 후기는 수정·삭제할 수 없고, 운영팀이 숨김 처리할 수 있다(숨긴 후기는 평점·목록에서 제외).

create table public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  reservation_id uuid not null unique references public.product_reservations (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  provider_id uuid not null references public.provider_profiles (user_id) on delete restrict,
  customer_id uuid not null references public.profiles (id) on delete restrict,
  rating smallint not null check (rating between 1 and 5),
  body text not null check (char_length(body) between 10 and 1000),
  provider_reply text check (provider_reply is null or char_length(provider_reply) between 2 and 500),
  provider_replied_at timestamptz,
  is_hidden boolean not null default false,
  hidden_reason text check (hidden_reason is null or char_length(hidden_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index product_reviews_product_idx on public.product_reviews (product_id, created_at desc) where not is_hidden;
create index product_reviews_provider_idx on public.product_reviews (provider_id, created_at desc);
create trigger product_reviews_set_updated_at before update on public.product_reviews
  for each row execute function private.set_updated_at();
alter table public.product_reviews enable row level security;
revoke all on public.product_reviews from public, anon, authenticated;

-- 작성 후에는 사업자 답글·숨김 상태만 바뀔 수 있다. 삭제 금지.
create function private.guard_product_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.reservation_id, new.product_id, new.provider_id, new.customer_id, new.rating, new.body, new.created_at)
     is distinct from
     (old.reservation_id, old.product_id, old.provider_id, old.customer_id, old.rating, old.body, old.created_at) then
    raise exception '작성한 후기는 수정할 수 없습니다' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_product_review() from public, anon, authenticated;
create trigger product_reviews_guard before update on public.product_reviews
  for each row execute function private.guard_product_review();
create trigger product_reviews_no_delete before delete on public.product_reviews
  for each row execute function private.block_mutation();

-- 1. 고객: 후기 쓸 수 있는 예약 / 후기 작성 ---------------------------------------------------------------
create function public.my_reviewable_reservations()
returns table (reservation_id uuid, product_slug text, product_title text, provider_name text, event_day date)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, p.slug, r.product_title, pp.display_name, r.event_day
    from public.product_reservations r
    join public.products p on p.id = r.product_id
    join public.provider_profiles pp on pp.user_id = r.provider_id
   where r.customer_id = auth.uid() and r.status = 'accepted'
     and r.event_day < (now() at time zone 'Asia/Seoul')::date
     and not exists (select 1 from public.product_reviews v where v.reservation_id = r.id)
   order by r.event_day desc
   limit 50
$$;

create function public.customer_write_product_review(p_reservation_id uuid, p_rating integer, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  r public.product_reservations;
  v_id uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then raise exception '별점은 1~5점으로 골라 주세요' using errcode = '22023'; end if;
  if char_length(v_body) < 10 or char_length(v_body) > 1000 then
    raise exception '후기는 10자 이상 1000자 이하로 적어 주세요' using errcode = '22023';
  end if;
  select * into r from public.product_reservations where id = p_reservation_id and customer_id = v_user;
  if not found then raise exception '예약을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if r.status <> 'accepted' then raise exception '확정된 예약에만 후기를 쓸 수 있어요' using errcode = '22023'; end if;
  if r.event_day >= (now() at time zone 'Asia/Seoul')::date then
    raise exception '행사일이 지난 뒤에 후기를 쓸 수 있어요' using errcode = '22023';
  end if;
  begin
    insert into public.product_reviews (reservation_id, product_id, provider_id, customer_id, rating, body)
    values (r.id, r.product_id, r.provider_id, v_user, p_rating, v_body) returning id into v_id;
  exception when unique_violation then
    raise exception '이미 후기를 남긴 예약이에요' using errcode = '22023';
  end;
  perform private.notify(r.provider_id, 'review.created', '새 후기가 등록되었어요',
                         '"' || left(r.product_title, 40) || '" 별점 ' || p_rating::text || '점', '/provider/reviews');
  return v_id;
end;
$$;

-- 2. 사업자: 받은 후기 보기 / 답글 -------------------------------------------------------------------------
create function public.provider_product_reviews()
returns table (
  review_id uuid, product_title text, rating smallint, body text, author text, created_at timestamptz,
  provider_reply text, provider_replied_at timestamptz, is_hidden boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, r.product_title, v.rating, v.body, left(c.nickname, 1) || '***', v.created_at,
         v.provider_reply, v.provider_replied_at, v.is_hidden
    from public.product_reviews v
    join public.product_reservations r on r.id = v.reservation_id
    join public.profiles c on c.id = v.customer_id
   where v.provider_id = auth.uid()
   order by v.created_at desc
   limit 100
$$;

create function public.provider_reply_product_review(p_review_id uuid, p_reply text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_reply text := btrim(coalesce(p_reply, ''));
  v public.product_reviews;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if char_length(v_reply) < 2 or char_length(v_reply) > 500 then
    raise exception '답글은 2자 이상 500자 이하로 적어 주세요' using errcode = '22023';
  end if;
  select * into v from public.product_reviews where id = p_review_id and provider_id = v_user for update;
  if not found then raise exception '후기를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.is_hidden then raise exception '숨김 처리된 후기에는 답글을 달 수 없어요' using errcode = '22023'; end if;
  update public.product_reviews set provider_reply = v_reply, provider_replied_at = now() where id = v.id;
end;
$$;

-- 3. 고객(공개): 상품 후기 + 사업자 신뢰도 요약 ---------------------------------------------------------------
-- 신뢰도 = 사업자의 전체 후기 평점·개수 + 확정되고 행사일이 지난 예약 수(진행 실적). 숨긴 후기는 제외.
create function public.public_get_product_reviews(p_slug text, p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  p public.products;
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 50);
begin
  select * into p from public.products where slug = p_slug;
  if not found or not private.product_is_public(p.id) then return null; end if;
  return jsonb_build_object(
    'product', (select jsonb_build_object('count', count(*), 'avg', round(avg(rating)::numeric, 1))
                  from public.product_reviews where product_id = p.id and not is_hidden),
    'provider', jsonb_build_object(
      'review_count', (select count(*) from public.product_reviews where provider_id = p.provider_id and not is_hidden),
      'avg', (select round(avg(rating)::numeric, 1) from public.product_reviews where provider_id = p.provider_id and not is_hidden),
      'completed', (select count(*) from public.product_reservations
                     where provider_id = p.provider_id and status = 'accepted' and event_day < (now() at time zone 'Asia/Seoul')::date)),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('rating', t.rating, 'body', t.body, 'author', t.author,
                                          'created_at', t.created_at, 'reply', t.provider_reply) order by t.created_at desc)
        from (select v.rating, v.body, left(c.nickname, 1) || '***' as author, v.created_at, v.provider_reply
                from public.product_reviews v join public.profiles c on c.id = v.customer_id
               where v.product_id = p.id and not v.is_hidden
               order by v.created_at desc limit v_limit) t), '[]'::jsonb));
end;
$$;

-- 4. 관리자: 후기 목록 / 숨김 ----------------------------------------------------------------------------------
create function public.admin_list_reservation_reviews(p_hidden boolean default null)
returns table (
  review_id uuid, product_title text, provider_name text, rating smallint, body text, author text,
  created_at timestamptz, provider_reply text, is_hidden boolean, hidden_reason text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  return query
    select v.id, r.product_title, pp.display_name, v.rating, v.body, c.nickname, v.created_at, v.provider_reply, v.is_hidden, v.hidden_reason
      from public.product_reviews v
      join public.product_reservations r on r.id = v.reservation_id
      join public.provider_profiles pp on pp.user_id = v.provider_id
      join public.profiles c on c.id = v.customer_id
     where p_hidden is null or v.is_hidden = p_hidden
     order by v.created_at desc
     limit 200;
end;
$$;

create function public.admin_hide_reservation_review(p_review_id uuid, p_hidden boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v public.product_reviews;
  v_to boolean := coalesce(p_hidden, false);
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 2 then raise exception '사유를 입력하세요' using errcode = '22023'; end if;
  select * into v from public.product_reviews where id = p_review_id for update;
  if not found then raise exception '후기를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.is_hidden = v_to then return; end if;
  update public.product_reviews set is_hidden = v_to, hidden_reason = case when v_to then v_reason else null end where id = v.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', case when v_to then 'product_review.hide' else 'product_review.unhide' end, 'product_review', v.id,
          jsonb_build_object('is_hidden', v.is_hidden), jsonb_build_object('is_hidden', v_to), v_reason);
  if v_to then
    perform private.notify(v.customer_id, 'review.hidden', '후기가 숨김 처리되었어요', v_reason, '/me/reservations');
  end if;
end;
$$;

revoke all on function public.my_reviewable_reservations() from public, anon;
grant execute on function public.my_reviewable_reservations() to authenticated;
revoke all on function public.customer_write_product_review(uuid, integer, text) from public, anon;
grant execute on function public.customer_write_product_review(uuid, integer, text) to authenticated;
revoke all on function public.provider_product_reviews() from public, anon;
grant execute on function public.provider_product_reviews() to authenticated;
revoke all on function public.provider_reply_product_review(uuid, text) from public, anon;
grant execute on function public.provider_reply_product_review(uuid, text) to authenticated;
revoke all on function public.public_get_product_reviews(text, integer) from public;
grant execute on function public.public_get_product_reviews(text, integer) to anon, authenticated;
revoke all on function public.admin_list_reservation_reviews(boolean) from public, anon;
grant execute on function public.admin_list_reservation_reviews(boolean) to authenticated;
revoke all on function public.admin_hide_reservation_review(uuid, boolean, text) from public, anon;
grant execute on function public.admin_hide_reservation_review(uuid, boolean, text) to authenticated;
