-- 행사 맞춤 구성: 고객이 행사 조건을 적으면 조건에 맞는 등록 상품을 조합해 보고, 저장·예약한다.
-- * 견적 입찰이 아니다. 가격은 전문가가 이미 등록한 상품 가격만 쓰고, 전문가는 가격을 제안할 수 없다.
-- * 전문가의 "참여 가능" 답변은 예약이 아니다. 고객이 예약해야 요청이 만들어진다.
-- * 전문가에게는 행사 종류·날짜·지역·필요한 서비스·분위기·요청사항만 보인다. 고객 이름·연락처·예산·상세 장소는 보이지 않는다.

create table public.event_plans (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles (id) on delete restrict,
  event_type_slug text not null references public.event_types (slug),
  event_day date not null,
  region text not null check (char_length(region) between 1 and 20),
  venue text not null default '' check (char_length(venue) <= 100),
  budget integer check (budget between 10000 and 1000000000),
  categories text[] not null check (cardinality(categories) between 1 and 5),
  styles text[] not null default '{}' check (cardinality(styles) <= 5),
  note text not null default '' check (char_length(note) <= 500),
  selection jsonb not null default '[]'::jsonb check (jsonb_typeof(selection) = 'array'), -- [{"slug","options"}]
  status text not null default 'open' check (status in ('open', 'booked', 'closed')),
  order_id uuid unique references public.product_orders (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'booked') = (order_id is not null))
);
create index event_plans_customer_idx on public.event_plans (customer_id, created_at desc);
alter table public.event_plans enable row level security;
revoke all on public.event_plans from public, anon, authenticated;
create trigger event_plans_set_updated_at before update on public.event_plans for each row execute function private.set_updated_at();

create table public.event_plan_invites (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.event_plans (id) on delete restrict,
  provider_id uuid not null references public.profiles (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  response text not null default 'pending' check (response in ('pending', 'available', 'unavailable', 'consult')),
  note text not null default '' check (char_length(note) <= 300),
  responded_at timestamptz,
  created_at timestamptz not null default now(),
  unique (plan_id, product_id)
);
create index event_plan_invites_provider_idx on public.event_plan_invites (provider_id, created_at desc);
alter table public.event_plan_invites enable row level security;
revoke all on public.event_plan_invites from public, anon, authenticated;

-- 조건에 맞는 공개 상품 후보: 날짜가 열려 있고, 지역·행사 종류가 맞고, 필요한 분야만 담당하는 상품 (분야별 최대 12개)
create function private.plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
returns table (product_id uuid, provider_id uuid, slug text, covers text[], version_id uuid, starting_price integer, style_hits integer, review_count bigint, rating_avg numeric)
language sql stable security definer set search_path = '' as $$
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
$$;

create function public.public_plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[] default '{}')
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'slug', c.slug, 'title', v.title, 'summary', v.summary, 'covers', to_jsonb(c.covers), 'starting_price', v.starting_price, 'price_note', v.price_note,
      'price_type', v.price_type, 'service_duration', v.service_duration, 'style_hits', c.style_hits, 'review_count', c.review_count, 'rating_avg', c.rating_avg,
      'provider_name', pp.display_name, 'provider_slug', pp.slug,
      'cover_path', (select f.storage_path from public.product_version_photos f where f.version_id = v.id order by f.position limit 1),
      'team', coalesce((select jsonb_agg(t.name) from public.public_product_team(c.slug) t), '[]'::jsonb),
      'options', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price) order by o.position)
                             from public.product_version_options o where o.version_id = v.id), '[]'::jsonb))
      order by c.style_hits desc, c.rating_avg desc nulls last, v.starting_price, c.slug), '[]'::jsonb)
    from private.plan_candidates(p_event_type, p_day, p_region, p_categories[1:5], p_styles[1:5]) c
    join public.product_versions v on v.id = c.version_id
    join public.provider_profiles pp on pp.user_id = c.provider_id
$$;

-- 고른 상품이 실제로 조건에 맞는지 확인하고 정리한 값을 돌려준다
create function private.check_plan_selection(p_items jsonb, p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
$$;

create function public.customer_save_event_plan(
  p_event_type text, p_day date, p_region text, p_categories text[], p_items jsonb,
  p_budget integer default null, p_venue text default '', p_styles text[] default '{}', p_note text default '', p_ask_providers boolean default false)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Seoul')::date;
  v_cats text[];
  v_styles text[];
  v_note text := btrim(coalesce(p_note, ''));
  v_id uuid;
  v_items jsonb;
  i record;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = v_user and status = 'active') then raise exception '이용할 수 없는 계정이에요' using errcode = '42501'; end if;
  if not exists (select 1 from public.event_types where slug = p_event_type and is_active) then raise exception '행사 종류를 골라 주세요' using errcode = '22023'; end if;
  if p_day is null or p_day < v_today or p_day > v_today + 365 then raise exception '오늘부터 1년 안의 날짜를 골라 주세요' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_region, ''))) not between 1 and 20 then raise exception '지역을 골라 주세요' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct c), '{}') into v_cats from unnest(coalesce(p_categories, '{}')) c;
  if cardinality(v_cats) not between 1 and 5 or (select count(*) from public.provider_categories where slug = any (v_cats) and is_active) <> cardinality(v_cats) then
    raise exception '필요한 서비스를 1~5개 골라 주세요' using errcode = '22023';
  end if;
  if p_budget is not null and p_budget not between 10000 and 1000000000 then raise exception '예산은 1만 원 이상으로 적어 주세요' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_venue, ''))) > 100 then raise exception '장소는 100자까지 적을 수 있어요' using errcode = '22023'; end if;
  if char_length(v_note) > 500 then raise exception '요청사항은 500자까지 적을 수 있어요' using errcode = '22023'; end if;
  if v_note ~ '01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}' or v_note ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    raise exception '요청사항에는 전화번호나 이메일을 적지 말아 주세요. 연락처는 예약이 확정된 뒤 나눌 수 있어요' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct left(btrim(s), 20)), '{}') into v_styles from unnest(coalesce(p_styles, '{}')) s where btrim(s) <> '';
  if cardinality(v_styles) > 5 then raise exception '분위기는 5개까지 고를 수 있어요' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended('event_plan:' || v_user::text, 0));
  if (select count(*) from public.event_plans where customer_id = v_user and status = 'open' and event_day >= v_today) >= 10 then
    raise exception '진행 중인 행사 구성은 10개까지 저장할 수 있어요' using errcode = '22023';
  end if;
  v_items := private.check_plan_selection(p_items, p_event_type, p_day, btrim(p_region), v_cats, v_styles);
  insert into public.event_plans (customer_id, event_type_slug, event_day, region, venue, budget, categories, styles, note, selection)
  values (v_user, p_event_type, p_day, btrim(p_region), btrim(coalesce(p_venue, '')), p_budget, v_cats, v_styles, v_note, v_items) returning id into v_id;
  if coalesce(p_ask_providers, false) then
    if (select count(distinct plan_id) from public.event_plan_invites n join public.event_plans e on e.id = n.plan_id
         where e.customer_id = v_user and n.created_at > now() - interval '1 day') >= 5 then
      raise exception '참여 가능 여부는 하루 5번까지 물어볼 수 있어요' using errcode = '54000';
    end if;
    for i in select c.product_id, c.provider_id from private.plan_candidates(p_event_type, p_day, btrim(p_region), v_cats, v_styles) c where c.provider_id <> v_user loop
      insert into public.event_plan_invites (plan_id, provider_id, product_id) values (v_id, i.provider_id, i.product_id);
    end loop;
    perform private.notify(d.provider_id, 'event_plan.invited', '참여할 수 있는 행사가 있어요', to_char(p_day, 'YYYY-MM-DD') || ' · ' || btrim(p_region), '/provider/events')
       from (select distinct provider_id from public.event_plan_invites where plan_id = v_id) d;
  end if;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'event_plan.save', 'event_plan', v_id, jsonb_build_object('event_day', p_day, 'categories', to_jsonb(v_cats), 'asked', coalesce(p_ask_providers, false)));
  return v_id;
end;
$$;

create function public.my_event_plans(p_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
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
$$;

-- 저장한 구성을 예약한다: 전문가별 개별 예약이 만들어지고 하나의 주문으로 묶인다 (하나라도 안 되면 전체가 만들어지지 않는다)
create function public.customer_book_event_plan(p_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  e public.event_plans;
  v_order uuid;
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  select * into e from public.event_plans where id = p_id and customer_id = v_user for update;
  if not found then raise exception '행사 구성을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if e.status <> 'open' then raise exception '이미 예약했거나 닫은 구성이에요' using errcode = '22023'; end if;
  perform private.check_plan_selection(e.selection, e.event_type_slug, e.event_day, e.region, e.categories, e.styles);
  v_order := public.customer_request_order(e.selection, e.event_day,
    btrim(left(concat_ws(E'\n', '지역: ' || e.region || case when e.venue <> '' then ' / 장소: ' || e.venue else '' end,
                    case when cardinality(e.styles) > 0 then '분위기: ' || array_to_string(e.styles, ', ') end, nullif(e.note, '')), 1000)));
  update public.event_plans set status = 'booked', order_id = v_order where id = e.id;
  return v_order;
end;
$$;

create function public.customer_close_event_plan(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.event_plans set status = 'closed' where id = p_id and customer_id = auth.uid() and status = 'open';
  if not found then raise exception '닫을 수 있는 행사 구성이 없습니다' using errcode = 'P0002'; end if;
end;
$$;

create function public.provider_event_invites()
returns table (id uuid, product_title text, event_type_name text, event_day date, region text, categories text[], styles text[], note text,
               response text, response_note text, plan_status text, selected boolean, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, v.title, t.name, e.event_day, e.region,
         array(select c.name from public.provider_categories c where c.slug = any (e.categories) order by c.sort_order), e.styles, e.note,
         n.response, n.note, e.status, e.selection @> jsonb_build_array(jsonb_build_object('slug', p.slug)), n.created_at
    from public.event_plan_invites n
    join public.event_plans e on e.id = n.plan_id
    join public.event_types t on t.slug = e.event_type_slug
    join public.products p on p.id = n.product_id
    left join public.product_versions v on v.id = p.published_version_id
   where n.provider_id = auth.uid() and e.event_day >= (now() at time zone 'Asia/Seoul')::date
   order by (e.status = 'open' and n.response = 'pending') desc, e.event_day, n.created_at desc
   limit 100
$$;

create function public.provider_respond_event_invite(p_id uuid, p_response text, p_note text default '')
returns void language plpgsql security definer set search_path = '' as $$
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
$$;

-- 관리자: 구성 현황 (요청사항·상세 장소 같은 개인 내용은 보여 주지 않는다)
create function public.admin_list_event_plans()
returns table (id uuid, customer_nickname text, event_type_name text, event_day date, region text, budget integer, categories text[], status text,
               item_count integer, invited bigint, available bigint, unavailable bigint, consult bigint, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return query
    select e.id, c.nickname, t.name, e.event_day, e.region, e.budget,
           array(select k.name from public.provider_categories k where k.slug = any (e.categories) order by k.sort_order), e.status, jsonb_array_length(e.selection),
           count(n.id), count(n.id) filter (where n.response = 'available'), count(n.id) filter (where n.response = 'unavailable'), count(n.id) filter (where n.response = 'consult'), e.created_at
      from public.event_plans e join public.profiles c on c.id = e.customer_id join public.event_types t on t.slug = e.event_type_slug
      left join public.event_plan_invites n on n.plan_id = e.id
     group by e.id, c.nickname, t.name order by e.created_at desc limit 200;
end;
$$;

-- 탈퇴하면 열린 구성을 닫고 직접 적은 내용을 지운다
create function private.close_event_plans_on_withdrawn()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.event_plans set venue = '', note = '', status = case when status = 'open' then 'closed' else status end where customer_id = new.id;
  end if;
  return new;
end;
$$;
create trigger profiles_close_event_plans after update of status on public.profiles for each row execute function private.close_event_plans_on_withdrawn();
revoke all on function private.plan_candidates(text, date, text, text[], text[]) from public, anon, authenticated;
revoke all on function private.check_plan_selection(jsonb, text, date, text, text[], text[]) from public, anon, authenticated;
revoke all on function private.close_event_plans_on_withdrawn() from public, anon, authenticated;
revoke all on function public.public_plan_candidates(text, date, text, text[], text[]) from public, anon, authenticated;
grant execute on function public.public_plan_candidates(text, date, text, text[], text[]) to anon, authenticated;
revoke all on function public.customer_save_event_plan(text, date, text, text[], jsonb, integer, text, text[], text, boolean) from public, anon, authenticated;
grant execute on function public.customer_save_event_plan(text, date, text, text[], jsonb, integer, text, text[], text, boolean) to authenticated;
revoke all on function public.my_event_plans(uuid) from public, anon, authenticated;
grant execute on function public.my_event_plans(uuid) to authenticated;
revoke all on function public.customer_book_event_plan(uuid) from public, anon, authenticated;
grant execute on function public.customer_book_event_plan(uuid) to authenticated;
revoke all on function public.customer_close_event_plan(uuid) from public, anon, authenticated;
grant execute on function public.customer_close_event_plan(uuid) to authenticated;
revoke all on function public.provider_event_invites() from public, anon, authenticated;
grant execute on function public.provider_event_invites() to authenticated;
revoke all on function public.provider_respond_event_invite(uuid, text, text) from public, anon, authenticated;
grant execute on function public.provider_respond_event_invite(uuid, text, text) to authenticated;
revoke all on function public.admin_list_event_plans() from public, anon, authenticated;
grant execute on function public.admin_list_event_plans() to authenticated;
