-- ============================================================================
-- 웨딩 마켓플레이스 3단계(S1): 상품 등록 → 관리자 승인 → 고객 조회 (DB 설계)
--  - 신규 테이블·함수만 추가한다. 기존 모임·예약·결제·프로필 테이블과 함수는 건드리지 않는다.
--  - 상품은 "상품(products)"과 "버전(product_versions)"으로 나눈다.
--      · products          : 상품의 정체성 + 공개 상태 + "지금 공개 중인 버전" 지정(published_version_id)
--      · product_versions  : 내용(제목·가격·설명 등)과 심사 상태. 버전마다 따로 심사한다.
--    공개 중인 상품의 수정본은 새 버전(초안)으로 만들어 따로 심사한다.
--    승인되기 전에는 고객에게 항상 "기존 승인 버전"만 보이고, 반려되면 기존 버전이 그대로 남는다.
--    버전은 심사 요청 후 내용을 바꿀 수 없다 (승인된 버전도 동결, 교체되면 superseded).
--  - 쓰기는 모두 DB 함수로만 (표 직접 읽기·쓰기 권한 없음), 상태 변경은 감사 기록 + 알림.
--  - 결제·주문·예약은 이번 단계에 없다 (가격은 "시작가" 안내용 표시).
-- ============================================================================

-- 1. 행사 유형 ------------------------------------------------------------------
create table public.event_types (
  slug text primary key check (slug ~ '^[a-z_]{2,30}$'),
  name text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true
);
insert into public.event_types (slug, name, sort_order) values
  ('wedding',   '결혼식',        10),
  ('birthday',  '돌잔치·생일',   20),
  ('corporate', '기업·단체 행사', 30),
  ('other',     '기타 행사',     40);
alter table public.event_types enable row level security;
revoke all on public.event_types from public, anon, authenticated;

create function public.list_event_types()
returns table (slug text, name text)
language sql
stable
security definer
set search_path = ''
as $$
  select e.slug, e.name from public.event_types e where e.is_active order by e.sort_order, e.slug
$$;

-- 2. 상품 (정체성 + 공개 상태) --------------------------------------------------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.provider_profiles (user_id) on delete restrict,
  category_slug text not null references public.provider_categories (slug),
  slug text not null unique default ('g-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 10)),
  status text not null default 'active' check (status in ('active', 'archived', 'suspended')),
  published_version_id uuid,
  suspended_reason text check (suspended_reason is null or char_length(suspended_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_provider_idx on public.products (provider_id, status);
create trigger products_set_updated_at before update on public.products
  for each row execute function private.set_updated_at();
alter table public.products enable row level security;
revoke all on public.products from public, anon, authenticated;

-- 3. 상품 버전 (내용 + 심사 상태) -----------------------------------------------
create table public.product_versions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  version_no integer not null check (version_no >= 1),
  status text not null default 'draft'
    check (status in ('draft', 'submitted', 'revision_requested', 'approved', 'rejected', 'superseded')),
  title text not null default '' check (char_length(title) <= 60),
  summary text not null default '' check (char_length(summary) <= 80),
  description text not null default '' check (char_length(description) <= 3000),
  event_type_slug text references public.event_types (slug),
  regions text[] not null default '{}' check (cardinality(regions) <= 10),
  starting_price integer check (starting_price is null or starting_price between 0 and 100000000),
  price_note text not null default '' check (char_length(price_note) <= 200),
  inclusions text[] not null default '{}' check (cardinality(inclusions) <= 20),
  cancellation_policy text not null default '' check (char_length(cancellation_policy) <= 1000),
  submitted_at timestamptz,
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  review_note text check (review_note is null or char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, version_no),
  unique (id, product_id)
);
-- 상품마다 진행 중인 버전은 하나, 승인된(공개) 버전도 하나
create unique index product_versions_one_open on public.product_versions (product_id)
  where status in ('draft', 'submitted', 'revision_requested');
create unique index product_versions_one_approved on public.product_versions (product_id)
  where status = 'approved';
create trigger product_versions_set_updated_at before update on public.product_versions
  for each row execute function private.set_updated_at();
alter table public.product_versions enable row level security;
revoke all on public.product_versions from public, anon, authenticated;

-- 공개 버전 지정은 "같은 상품의 버전"만 가능 (다른 상품 버전이 섞이지 않게 복합 외래키)
alter table public.products
  add constraint products_published_version_fk
  foreign key (published_version_id, id) references public.product_versions (id, product_id);

-- 4. 버전별 옵션·사진 -----------------------------------------------------------
create table public.product_version_options (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.product_versions (id) on delete restrict,
  position smallint not null check (position between 0 and 9),
  name text not null check (char_length(name) between 1 and 40),
  extra_price integer not null default 0 check (extra_price between 0 and 100000000),
  description text not null default '' check (char_length(description) <= 200),
  unique (version_id, position)
);
alter table public.product_version_options enable row level security;
revoke all on public.product_version_options from public, anon, authenticated;

create table public.product_version_photos (
  id uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.product_versions (id) on delete restrict,
  position smallint not null check (position between 0 and 7),
  storage_path text not null check (char_length(storage_path) between 3 and 300 and storage_path !~ '\.\.'),
  alt text not null default '' check (char_length(alt) <= 100),
  unique (version_id, position)
);
alter table public.product_version_photos enable row level security;
revoke all on public.product_version_photos from public, anon, authenticated;

-- 5. 안전장치 트리거 (함수 밖에서도 데이터가 섞이거나 바뀌지 않게) ----------------
-- 5-1. 버전 상태 전이·내용 동결
create function private.guard_product_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status is distinct from old.status then
    if not ((old.status, new.status) in (
      ('draft', 'submitted'), ('draft', 'rejected'),
      ('revision_requested', 'submitted'), ('revision_requested', 'rejected'),
      ('submitted', 'approved'), ('submitted', 'revision_requested'), ('submitted', 'rejected'), ('submitted', 'draft'),
      ('approved', 'superseded')
    )) then
      raise exception '허용되지 않는 상품 상태 변경입니다 (% → %)', old.status, new.status using errcode = '22023';
    end if;
  end if;
  if old.status in ('submitted', 'approved', 'rejected', 'superseded') and
     (old.product_id, old.version_no, old.title, old.summary, old.description, old.event_type_slug, old.regions,
      old.starting_price, old.price_note, old.inclusions, old.cancellation_policy)
     is distinct from
     (new.product_id, new.version_no, new.title, new.summary, new.description, new.event_type_slug, new.regions,
      new.starting_price, new.price_note, new.inclusions, new.cancellation_policy) then
    raise exception '심사 중이거나 확정된 상품 버전은 내용을 바꿀 수 없습니다' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_product_version() from public, anon, authenticated;
create trigger product_versions_guard before update on public.product_versions
  for each row execute function private.guard_product_version();

-- 5-2. 옵션·사진은 편집 가능한 버전(초안·수정 요청)에서만 바뀌고, 사진은 본인 폴더만 쓴다
create function private.guard_product_version_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version uuid := case tg_op when 'DELETE' then old.version_id else new.version_id end;
  v_status text;
  v_provider uuid;
begin
  select v.status, p.provider_id into v_status, v_provider
    from public.product_versions v join public.products p on p.id = v.product_id
   where v.id = v_version;
  if v_status is null or v_status not in ('draft', 'revision_requested') then
    raise exception '심사 중이거나 확정된 상품 버전의 옵션·사진은 바꿀 수 없습니다' using errcode = '22023';
  end if;
  if tg_op <> 'DELETE' then
    if tg_table_name = 'product_version_photos' then
      if split_part(to_jsonb(new) ->> 'storage_path', '/', 1) <> v_provider::text then
        raise exception '본인 폴더의 사진만 사용할 수 있습니다' using errcode = '22023';
      end if;
    end if;
  end if;
  return case tg_op when 'DELETE' then old else new end;
end;
$$;
revoke all on function private.guard_product_version_child() from public, anon, authenticated;
create trigger product_version_options_guard before insert or update or delete on public.product_version_options
  for each row execute function private.guard_product_version_child();
create trigger product_version_photos_guard before insert or update or delete on public.product_version_photos
  for each row execute function private.guard_product_version_child();

-- 5-3. 공개 버전 지정은 "승인된 같은 상품 버전"만, 해제 불가, 소유자·분야 불변
create function private.guard_product()
returns trigger
language plpgsql
set search_path = ''
as $$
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
$$;
revoke all on function private.guard_product() from public, anon, authenticated;
create trigger products_guard before update on public.products
  for each row execute function private.guard_product();

-- 5-4. 삭제 금지 (심사 이력 보존)
create trigger products_no_delete before delete on public.products
  for each row execute function private.block_mutation();
create trigger product_versions_no_delete before delete on public.product_versions
  for each row execute function private.block_mutation();

-- 6. 공개 조건 ------------------------------------------------------------------
-- 6-1. 전문가 노출 자격: 입점 승인 + 사업자 확인 + 활동 중 회원 (사업자 변경 심사 중에는 기존 공개를 유지)
create function private.provider_is_listable(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.provider_profiles where user_id = p_user and status = 'approved')
     and exists (select 1 from public.provider_business where user_id = p_user)
     and exists (select 1 from public.profiles where id = p_user and status = 'active')
$$;
revoke all on function private.provider_is_listable(uuid) from public, anon, authenticated;

-- 6-2. 상품 공개 조건: 상품 활성 + 승인된 공개 버전 + 노출 자격
create function private.product_is_public(p_product uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.products p
      join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
     where p.id = p_product and p.status = 'active' and private.provider_is_listable(p.provider_id))
$$;
revoke all on function private.product_is_public(uuid) from public, anon, authenticated;

-- 7. 버전 → JSON (공개용은 내부 항목 제외) ------------------------------------------
create function private.product_version_json(p_version uuid, p_internal boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
      'slug', p.slug, 'version_no', v.version_no, 'title', v.title, 'summary', v.summary,
      'description', v.description, 'category_slug', p.category_slug, 'event_type_slug', v.event_type_slug,
      'regions', to_jsonb(v.regions), 'starting_price', v.starting_price, 'price_note', v.price_note,
      'inclusions', to_jsonb(v.inclusions), 'cancellation_policy', v.cancellation_policy,
      'options', coalesce((select jsonb_agg(jsonb_build_object('name', o.name, 'extra_price', o.extra_price,
                                                               'description', o.description) order by o.position)
                             from public.product_version_options o where o.version_id = v.id), '[]'::jsonb),
      'photos', coalesce((select jsonb_agg(jsonb_build_object('path', f.storage_path, 'alt', f.alt) order by f.position)
                            from public.product_version_photos f where f.version_id = v.id), '[]'::jsonb)
    ) || case when p_internal then
      jsonb_build_object('version_id', v.id, 'product_id', p.id, 'status', v.status, 'product_status', p.status,
                         'published_version_id', p.published_version_id, 'submitted_at', v.submitted_at,
                         'reviewed_at', v.reviewed_at, 'review_note', v.review_note)
    else '{}'::jsonb end
    from public.product_versions v join public.products p on p.id = v.product_id
   where v.id = p_version
$$;
revoke all on function private.product_version_json(uuid, boolean) from public, anon, authenticated;

-- 8. 고객 조회 (비로그인 포함) ---------------------------------------------------
create function public.public_list_products(
  p_category text default null, p_event_type text default null, p_region text default null,
  p_sort text default 'recent', p_limit integer default 24, p_offset integer default 0
)
returns table (
  slug text, title text, summary text, category_slug text, category_name text,
  event_type_slug text, event_type_name text, regions text[], starting_price integer,
  cover_path text, provider_slug text, provider_name text, published_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.slug, v.title, v.summary, p.category_slug, c.name, v.event_type_slug, et.name, v.regions,
         v.starting_price, ph.storage_path, pp.slug, pp.display_name, v.reviewed_at
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
    left join lateral (select f.storage_path from public.product_version_photos f
                        where f.version_id = v.id order by f.position limit 1) ph on true
   where p.status = 'active'
     and private.provider_is_listable(p.provider_id)
     and (p_category is null or p.category_slug = p_category)
     and (p_event_type is null or v.event_type_slug = p_event_type)
     and (p_region is null or p_region = any (v.regions))
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
$$;

create function public.public_get_product(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.product_version_json(v.id, false)
         || jsonb_build_object(
              'category_name', c.name, 'event_type_name', et.name, 'published_at', v.reviewed_at,
              'provider', jsonb_build_object('slug', pp.slug, 'name', pp.display_name, 'headline', pp.headline,
                                             'verification_level', pp.verification_level))
    from public.products p
    join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
    join public.provider_profiles pp on pp.user_id = p.provider_id
    join public.provider_categories c on c.slug = p.category_slug
    left join public.event_types et on et.slug = v.event_type_slug
   where p.slug = p_slug and p.status = 'active' and private.provider_is_listable(p.provider_id)
$$;

-- 9. 사업자: 등록·수정·심사 요청 ----------------------------------------------------
create function public.provider_create_product()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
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
$$;

create function public.provider_save_product_version(
  p_version_id uuid, p_title text, p_summary text, p_description text, p_event_type text,
  p_regions text[], p_starting_price integer, p_price_note text, p_inclusions text[],
  p_cancellation_policy text, p_options jsonb, p_photos jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v public.product_versions;
  v_regions text[];
  v_inclusions text[];
  v_item jsonb;
  v_name text;
  v_price integer;
  v_path text;
  i integer;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = v_user for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'revision_requested') then
    raise exception '심사 중이거나 확정된 버전은 수정할 수 없어요. 새 수정본을 만들어 주세요' using errcode = '22023';
  end if;
  if p_event_type is not null and not exists (select 1 from public.event_types where slug = p_event_type and is_active) then
    raise exception '없는 행사 유형입니다' using errcode = '22023';
  end if;
  if p_starting_price is not null and p_starting_price not between 0 and 100000000 then
    raise exception '시작가는 0원 이상 1억 원 이하로 입력하세요' using errcode = '22023';
  end if;

  select coalesce(array_agg(x order by o), '{}') into v_regions
    from (select btrim(r) as x, min(ord) as o from unnest(coalesce(p_regions, '{}')) with ordinality as t(r, ord)
           where btrim(r) <> '' group by btrim(r)) s;
  if cardinality(v_regions) > 10 or exists (select 1 from unnest(v_regions) r where char_length(r) > 20) then
    raise exception '활동 지역은 최대 10곳, 한 곳당 20자까지예요' using errcode = '22023';
  end if;
  select coalesce(array_agg(btrim(r) order by ord), '{}') into v_inclusions
    from unnest(coalesce(p_inclusions, '{}')) with ordinality as t(r, ord) where btrim(r) <> '';
  if cardinality(v_inclusions) > 20 or exists (select 1 from unnest(v_inclusions) r where char_length(r) > 100) then
    raise exception '포함 내용은 최대 20줄, 한 줄당 100자까지예요' using errcode = '22023';
  end if;

  if p_options is not null and jsonb_typeof(p_options) <> 'array' then
    raise exception '옵션 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if p_photos is not null and jsonb_typeof(p_photos) <> 'array' then
    raise exception '사진 형식이 올바르지 않습니다' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_options, '[]'::jsonb)) > 10 then
    raise exception '옵션은 최대 10개까지예요' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) > 8 then
    raise exception '사진은 최대 8장까지예요' using errcode = '22023';
  end if;

  update public.product_versions set
    title = btrim(coalesce(p_title, '')), summary = btrim(coalesce(p_summary, '')),
    description = btrim(coalesce(p_description, '')), event_type_slug = p_event_type,
    regions = v_regions, starting_price = p_starting_price, price_note = btrim(coalesce(p_price_note, '')),
    inclusions = v_inclusions, cancellation_policy = btrim(coalesce(p_cancellation_policy, ''))
  where id = v.id;

  delete from public.product_version_options where version_id = v.id;
  for i in 0 .. jsonb_array_length(coalesce(p_options, '[]'::jsonb)) - 1 loop
    v_item := p_options -> i;
    v_name := btrim(coalesce(v_item ->> 'name', ''));
    if v_name = '' or char_length(v_name) > 40 then
      raise exception '옵션 이름은 1~40자로 입력하세요' using errcode = '22023';
    end if;
    begin
      v_price := coalesce(nullif(v_item ->> 'extra_price', ''), '0')::integer;
    exception when others then
      raise exception '옵션 추가 금액이 올바르지 않습니다' using errcode = '22023';
    end;
    if v_price not between 0 and 100000000 then
      raise exception '옵션 추가 금액은 0원 이상 1억 원 이하로 입력하세요' using errcode = '22023';
    end if;
    insert into public.product_version_options (version_id, position, name, extra_price, description)
    values (v.id, i, v_name, v_price, left(btrim(coalesce(v_item ->> 'description', '')), 200));
  end loop;

  delete from public.product_version_photos where version_id = v.id;
  for i in 0 .. jsonb_array_length(coalesce(p_photos, '[]'::jsonb)) - 1 loop
    v_item := p_photos -> i;
    v_path := btrim(coalesce(v_item ->> 'path', ''));
    if split_part(v_path, '/', 1) <> v_user::text or char_length(v_path) <= char_length(v_user::text) + 1 then
      raise exception '본인이 올린 사진만 사용할 수 있습니다' using errcode = '22023';
    end if;
    insert into public.product_version_photos (version_id, position, storage_path, alt)
    values (v.id, i, v_path, left(btrim(coalesce(v_item ->> 'alt', '')), 100));
  end loop;

  update public.products set updated_at = now() where id = v.product_id;
end;
$$;

create function public.provider_submit_product_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v public.product_versions;
  v_product public.products;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = v_user for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into v_product from public.products where id = v.product_id for update;
  if v_product.status <> 'active' then
    raise exception '보관했거나 판매가 중지된 상품은 심사를 요청할 수 없어요' using errcode = '22023';
  end if;
  if not private.can_sell(v_user) then
    raise exception '사업자 확인이 끝나지 않았거나 변경 심사 중이라 지금은 심사를 요청할 수 없어요' using errcode = '42501';
  end if;
  if v.status not in ('draft', 'revision_requested') then
    raise exception '이미 심사를 요청했거나 확정된 버전이에요' using errcode = '22023';
  end if;
  if char_length(v.title) < 2 then raise exception '상품명을 2자 이상 입력하세요' using errcode = '22023'; end if;
  if char_length(v.summary) < 5 then raise exception '한 줄 소개를 5자 이상 입력하세요' using errcode = '22023'; end if;
  if char_length(v.description) < 20 then raise exception '상세 설명을 20자 이상 입력하세요' using errcode = '22023'; end if;
  if v.event_type_slug is null then raise exception '행사 유형을 선택하세요' using errcode = '22023'; end if;
  if cardinality(v.regions) < 1 then raise exception '활동 지역을 1곳 이상 입력하세요' using errcode = '22023'; end if;
  if v.starting_price is null then raise exception '시작가를 입력하세요' using errcode = '22023'; end if;
  if char_length(v.cancellation_policy) < 10 then raise exception '취소·변경 정책을 10자 이상 입력하세요' using errcode = '22023'; end if;
  if not exists (select 1 from public.product_version_photos where version_id = v.id) then
    raise exception '사진을 1장 이상 올려 주세요' using errcode = '22023';
  end if;

  update public.product_versions set status = 'submitted', submitted_at = now(), review_note = null where id = v.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'product_version.submit', 'product_version', v.id,
          jsonb_build_object('status', v.status),
          jsonb_build_object('status', 'submitted', 'product_id', v.product_id, 'version_no', v.version_no));
end;
$$;

create function public.provider_withdraw_product_version(p_version_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v public.product_versions;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = v_user for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status <> 'submitted' then
    raise exception '심사 대기 중인 버전만 요청을 취소할 수 있어요' using errcode = '22023';
  end if;
  update public.product_versions set status = 'draft' where id = v.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'product_version.withdraw', 'product_version', v.id,
          jsonb_build_object('status', 'submitted'), jsonb_build_object('status', 'draft'));
end;
$$;

-- 공개 중인(또는 마지막) 버전을 복사해 새 수정본(초안)을 만든다. 기존 공개 버전은 그대로 유지된다.
create function public.provider_start_product_revision(p_product_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  p public.products;
  src public.product_versions;
  v_new uuid;
begin
  select * into p from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if p.status <> 'active' then
    raise exception '보관했거나 판매가 중지된 상품은 수정본을 만들 수 없어요' using errcode = '22023';
  end if;
  if exists (select 1 from public.product_versions
              where product_id = p.id and status in ('draft', 'submitted', 'revision_requested')) then
    raise exception '이미 진행 중인 수정본이 있어요. 그 수정본을 먼저 마무리해 주세요' using errcode = '22023';
  end if;
  select * into src from public.product_versions
   where product_id = p.id order by (id = p.published_version_id) desc, version_no desc limit 1;
  insert into public.product_versions (product_id, version_no, title, summary, description, event_type_slug, regions,
                                       starting_price, price_note, inclusions, cancellation_policy)
  values (p.id, (select max(version_no) + 1 from public.product_versions where product_id = p.id),
          src.title, src.summary, src.description, src.event_type_slug, src.regions,
          src.starting_price, src.price_note, src.inclusions, src.cancellation_policy)
  returning id into v_new;
  insert into public.product_version_options (version_id, position, name, extra_price, description)
    select v_new, position, name, extra_price, description from public.product_version_options where version_id = src.id;
  insert into public.product_version_photos (version_id, position, storage_path, alt)
    select v_new, position, storage_path, alt from public.product_version_photos where version_id = src.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product_version.start_revision', 'product_version', v_new,
          jsonb_build_object('product_id', p.id, 'copied_from', src.id));
  return v_new;
end;
$$;

create function public.provider_set_product_archived(p_product_id uuid, p_archived boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  p public.products;
  v_to text := case when coalesce(p_archived, false) then 'archived' else 'active' end;
begin
  select * into p from public.products where id = p_product_id and provider_id = v_user for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if p.status = 'suspended' then
    raise exception '운영팀이 판매를 중지한 상품이에요. 운영팀에 문의해 주세요' using errcode = '22023';
  end if;
  if p.status = v_to then return; end if;
  update public.products set status = v_to where id = p.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', case when v_to = 'archived' then 'product.archive' else 'product.unarchive' end,
          'product', p.id, jsonb_build_object('status', p.status), jsonb_build_object('status', v_to));
end;
$$;

-- 10. 사업자: 내 상품 보기 ------------------------------------------------------------
create function public.my_products()
returns table (
  product_id uuid, slug text, status text, category_slug text, is_public boolean,
  published_version_id uuid, published_title text, published_price integer,
  open_version_id uuid, open_version_no integer, open_status text, open_title text, open_review_note text,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, p.slug, p.status, p.category_slug, private.product_is_public(p.id),
         p.published_version_id, pv.title, pv.starting_price,
         ov.id, ov.version_no, ov.status, ov.title, ov.review_note, p.updated_at
    from public.products p
    left join public.product_versions pv on pv.id = p.published_version_id
    left join public.product_versions ov on ov.product_id = p.id and ov.status in ('draft', 'submitted', 'revision_requested')
   where p.provider_id = auth.uid()
   order by p.updated_at desc, p.id
$$;

create function public.my_product_versions(p_product_id uuid)
returns table (
  version_id uuid, version_no integer, status text, title text,
  submitted_at timestamptz, reviewed_at timestamptz, review_note text, is_published boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select v.id, v.version_no, v.status, v.title, v.submitted_at, v.reviewed_at, v.review_note,
         (v.id = p.published_version_id)
    from public.product_versions v join public.products p on p.id = v.product_id
   where p.id = p_product_id and p.provider_id = auth.uid()
   order by v.version_no desc
$$;

create function public.my_product_version(p_version_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select private.product_version_json(v.id, true)
    from public.product_versions v join public.products p on p.id = v.product_id
   where v.id = p_version_id and p.provider_id = auth.uid()
$$;

-- 11. 관리자: 심사 ---------------------------------------------------------------------
create function public.admin_list_product_reviews(p_status text default 'submitted')
returns table (
  version_id uuid, product_id uuid, product_slug text, version_no integer, status text, title text,
  category_slug text, provider_id uuid, provider_name text, is_revision boolean,
  submitted_at timestamptz, reviewed_at timestamptz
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
    select v.id, p.id, p.slug, v.version_no, v.status, v.title, p.category_slug, p.provider_id, pp.display_name,
           (p.published_version_id is not null and p.published_version_id <> v.id), v.submitted_at, v.reviewed_at
      from public.product_versions v
      join public.products p on p.id = v.product_id
      join public.provider_profiles pp on pp.user_id = p.provider_id
     where p_status is null or v.status = p_status
     order by case when v.status = 'submitted' then v.submitted_at end asc nulls last, v.updated_at desc, v.id;
end;
$$;

create function public.admin_get_product_version(p_version_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v public.product_versions;
  p public.products;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  select * into v from public.product_versions where id = p_version_id;
  if not found then raise exception '상품 버전을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into p from public.products where id = v.product_id;
  return private.product_version_json(v.id, true)
         || jsonb_build_object(
              'provider', (select jsonb_build_object('id', pp.user_id, 'name', pp.display_name, 'slug', pp.slug,
                                                     'can_sell', private.can_sell(pp.user_id))
                             from public.provider_profiles pp where pp.user_id = p.provider_id),
              'current_published',
                case when p.published_version_id is not null and p.published_version_id <> v.id
                     then private.product_version_json(p.published_version_id, true) end);
end;
$$;

create function public.admin_review_product_version(p_version_id uuid, p_action text, p_note text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.product_versions;
  p public.products;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_to text;
  v_old uuid;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if p_action not in ('approve', 'request_revision', 'reject') then
    raise exception '알 수 없는 심사 동작입니다' using errcode = '22023';
  end if;
  select * into v from public.product_versions where id = p_version_id for update;
  if not found then raise exception '상품 버전을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  select * into p from public.products where id = v.product_id for update;
  if v.status <> 'submitted' then
    raise exception '심사 대기 중인 버전만 처리할 수 있습니다' using errcode = '22023';
  end if;
  if p_action <> 'approve' and (v_note is null or char_length(v_note) < 2) then
    raise exception '수정 요청·반려에는 사유가 필요합니다' using errcode = '22023';
  end if;

  if p_action = 'approve' then
    if p.status <> 'active' then
      raise exception '보관했거나 판매가 중지된 상품은 승인할 수 없습니다' using errcode = '22023';
    end if;
    if not private.can_sell(p.provider_id) then
      raise exception '사업자 확인이 끝나지 않았거나 변경 심사 중이라 승인할 수 없습니다' using errcode = '22023';
    end if;
    v_old := p.published_version_id;
    if v_old is not null then
      update public.product_versions set status = 'superseded' where id = v_old;
    end if;
    update public.product_versions set status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
     where id = v.id;
    update public.products set published_version_id = v.id where id = p.id;
    v_to := 'approved';
    perform private.notify(p.provider_id, 'product.approved', '상품이 승인되어 공개되었어요',
                           '"' || v.title || '" 상품이 고객에게 보여요.', '/provider/products/' || p.id::text);
  else
    v_to := case p_action when 'reject' then 'rejected' else 'revision_requested' end;
    update public.product_versions set status = v_to, reviewed_by = auth.uid(), reviewed_at = now(), review_note = v_note
     where id = v.id;
    perform private.notify(p.provider_id,
                           case v_to when 'rejected' then 'product.rejected' else 'product.revision_requested' end,
                           case v_to when 'rejected' then '상품 심사가 반려되었어요' else '상품 수정 요청이 있어요' end,
                           v_note, '/provider/products/' || p.id::text);
  end if;

  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', 'product_version.' || p_action, 'product_version', v.id,
          jsonb_build_object('status', 'submitted', 'published_version_id', p.published_version_id),
          jsonb_build_object('status', v_to, 'product_id', p.id, 'version_no', v.version_no, 'replaced_version_id', v_old),
          v_note);
  return v_to;
end;
$$;

create function public.admin_set_product_suspension(p_product_id uuid, p_suspend boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.products;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_to text := case when coalesce(p_suspend, false) then 'suspended' else 'active' end;
begin
  if not private.is_admin() then
    raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501';
  end if;
  if v_reason is null or char_length(v_reason) < 2 then
    raise exception '사유를 입력하세요' using errcode = '22023';
  end if;
  select * into p from public.products where id = p_product_id for update;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v_to = 'suspended' and p.status <> 'active' then
    raise exception '공개 중인 상품만 판매를 중지할 수 있습니다' using errcode = '22023';
  end if;
  if v_to = 'active' and p.status <> 'suspended' then
    raise exception '판매가 중지된 상품만 해제할 수 있습니다' using errcode = '22023';
  end if;
  update public.products set status = v_to, suspended_reason = case when v_to = 'suspended' then v_reason end
   where id = p.id;
  perform private.notify(p.provider_id,
                         case v_to when 'suspended' then 'product.suspended' else 'product.unsuspended' end,
                         case v_to when 'suspended' then '상품 판매가 중지되었어요' else '상품 판매 중지가 해제되었어요' end,
                         v_reason, '/provider/products/' || p.id::text);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after, reason)
  values (auth.uid(), 'admin', case v_to when 'suspended' then 'product.suspend' else 'product.unsuspend' end,
          'product', p.id, jsonb_build_object('status', p.status), jsonb_build_object('status', v_to), v_reason);
end;
$$;

-- 12. 탈퇴 정리: 진행 중인 수정본은 반려로 닫고 상품은 보관 처리 (이력은 보존) --------------
create function private.on_member_withdrawn_products()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    update public.product_versions set status = 'rejected', review_note = '회원 탈퇴'
     where status in ('draft', 'submitted', 'revision_requested')
       and product_id in (select id from public.products where provider_id = new.id);
    update public.products set status = 'archived' where provider_id = new.id and status <> 'archived';
  end if;
  return new;
end;
$$;
revoke all on function private.on_member_withdrawn_products() from public, anon, authenticated;
create trigger profiles_on_withdrawn_products after update of status on public.profiles
  for each row execute function private.on_member_withdrawn_products();

-- 13. 사진 저장소 (공개 읽기, 본인 폴더에만 올리기) -----------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('product-photos', 'product-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy product_photos_insert_own on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy product_photos_update_own on storage.objects
  for update to authenticated
  using (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy product_photos_delete_own on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy product_photos_select_own on storage.objects
  for select to authenticated
  using (bucket_id = 'product-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- 14. 실행 권한 ------------------------------------------------------------------------------
revoke all on function public.list_event_types() from public;
grant execute on function public.list_event_types() to anon, authenticated;
revoke all on function public.public_list_products(text, text, text, text, integer, integer) from public;
grant execute on function public.public_list_products(text, text, text, text, integer, integer) to anon, authenticated;
revoke all on function public.public_get_product(text) from public;
grant execute on function public.public_get_product(text) to anon, authenticated;

revoke all on function public.provider_create_product() from public, anon;
grant execute on function public.provider_create_product() to authenticated;
revoke all on function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb) from public, anon;
grant execute on function public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb) to authenticated;
revoke all on function public.provider_submit_product_version(uuid) from public, anon;
grant execute on function public.provider_submit_product_version(uuid) to authenticated;
revoke all on function public.provider_withdraw_product_version(uuid) from public, anon;
grant execute on function public.provider_withdraw_product_version(uuid) to authenticated;
revoke all on function public.provider_start_product_revision(uuid) from public, anon;
grant execute on function public.provider_start_product_revision(uuid) to authenticated;
revoke all on function public.provider_set_product_archived(uuid, boolean) from public, anon;
grant execute on function public.provider_set_product_archived(uuid, boolean) to authenticated;
revoke all on function public.my_products() from public, anon;
grant execute on function public.my_products() to authenticated;
revoke all on function public.my_product_versions(uuid) from public, anon;
grant execute on function public.my_product_versions(uuid) to authenticated;
revoke all on function public.my_product_version(uuid) from public, anon;
grant execute on function public.my_product_version(uuid) to authenticated;
revoke all on function public.admin_list_product_reviews(text) from public, anon;
grant execute on function public.admin_list_product_reviews(text) to authenticated;
revoke all on function public.admin_get_product_version(uuid) from public, anon;
grant execute on function public.admin_get_product_version(uuid) to authenticated;
revoke all on function public.admin_review_product_version(uuid, text, text) from public, anon;
grant execute on function public.admin_review_product_version(uuid, text, text) to authenticated;
revoke all on function public.admin_set_product_suspension(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_product_suspension(uuid, boolean, text) to authenticated;
