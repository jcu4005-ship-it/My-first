-- 1단계(M2·M3): 카테고리 2단계 구조와 다중 연결 (D-043, D-047, D-050)
--  · 행사(event_types)와 직군(provider_categories)을 각각 상위-하위로 넓힌다. 표를 새로 만들지 않고 칸만 더한다.
--  · 상태: open 열림 / coming_soon 준비 중 / hidden 숨김. 기존 is_active 는 "open 인가"로 계속 맞춰 둔다 (이전 화면 호환).
--  · 메이트와 상품은 행사·직군을 여러 개 가질 수 있다. 기존 칸(provider_profiles.category_slug, products.category_slug,
--    product_versions.event_type_slug)은 "대표" 값으로 남기고 연결 표에 항상 함께 들어간다.
--  · 삭제 없음: 쓰지 않는 기존 분류는 숨기기만 한다. 회원·상품·예약 데이터는 그대로다.

-- ── 1. 분류 표 확장 ───────────────────────────────────────────────────────────
alter table public.event_types
  add column parent_slug text references public.event_types (slug),
  add column name_en text not null default '',
  add column description text not null default '',
  add column icon text not null default '',
  add column image_path text,
  add column status text not null default 'open',
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
alter table public.provider_categories
  add column parent_slug text references public.provider_categories (slug),
  add column name_en text not null default '',
  add column icon text not null default '',
  add column image_path text,
  add column status text not null default 'open',
  add column extra_docs text not null default '',
  add column created_at timestamptz not null default now(),
  add column updated_at timestamptz not null default now();
comment on column public.provider_categories.extra_docs is '입점 때 추가로 확인할 서류 안내 (비어 있으면 없음)';

update public.event_types set status = 'hidden' where not is_active;
update public.provider_categories set status = 'hidden' where not is_active;
alter table public.event_types add constraint event_types_status_check check (status in ('open', 'coming_soon', 'hidden'));
alter table public.provider_categories add constraint provider_categories_status_check check (status in ('open', 'coming_soon', 'hidden'));
create index event_types_parent on public.event_types (parent_slug);
create index provider_categories_parent on public.provider_categories (parent_slug);

-- 상태와 is_active 맞추기 + 2단계까지만 허용
create function private.guard_category()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_bad boolean;
begin
  if tg_op = 'INSERT' then
    if new.status = 'open' and not new.is_active then new.status := 'hidden'; end if; -- 이전 화면은 is_active 만 보낸다
  elsif new.status is not distinct from old.status and new.is_active is distinct from old.is_active then
    new.status := case when new.is_active then 'open' else 'hidden' end;
  end if;
  new.is_active := new.status = 'open';
  new.updated_at := now();
  if new.parent_slug is not null then
    if new.parent_slug = new.slug then raise exception '자기 자신을 상위로 고를 수 없어요' using errcode = '22023'; end if;
    execute format('select exists (select 1 from %1$s where slug = $1 and parent_slug is not null) or exists (select 1 from %1$s where parent_slug = $2)', tg_relid::regclass)
      into v_bad using new.parent_slug, new.slug;
    if v_bad then raise exception '카테고리는 상위와 하위 2단계까지만 만들 수 있어요' using errcode = '22023'; end if;
  end if;
  return new;
end;
$$;
create trigger event_types_guard before insert or update on public.event_types for each row execute function private.guard_category();
create trigger provider_categories_guard before insert or update on public.provider_categories for each row execute function private.guard_category();
create trigger event_types_no_delete before delete on public.event_types for each row execute function private.block_mutation();
create trigger provider_categories_no_delete before delete on public.provider_categories for each row execute function private.block_mutation();

-- ── 2. 행사 6개 (웨딩만 열림) ──────────────────────────────────────────────────
insert into public.event_types (slug, name, name_en, description, icon, sort_order, status) values
  ('wedding', '웨딩', 'WEDDING', '결혼식과 웨딩 준비', 'heart', 10, 'open'),
  ('corporate', '기업 행사', 'BUSINESS', '기업과 단체의 비즈니스 행사', 'briefcase', 20, 'coming_soon'),
  ('celebration', '가족·기념 행사', 'CELEBRATION', '돌잔치, 생일, 환갑·칠순, 기념일', 'cake', 30, 'coming_soon'),
  ('party', '파티·모임', 'PARTY', '개인과 단체의 파티와 모임', 'party', 40, 'coming_soon'),
  ('brand', '브랜드·마케팅 행사', 'BRAND', '팝업, 브랜드 런칭, 마케팅 행사', 'megaphone', 50, 'coming_soon'),
  ('experience', '여행·문화 경험', 'EXPERIENCE', '여행, 클래스, 체험 프로그램', 'compass', 60, 'coming_soon')
on conflict (slug) do update set name = excluded.name, name_en = excluded.name_en, description = excluded.description,
  icon = excluded.icon, sort_order = excluded.sort_order, status = excluded.status;
update public.event_types set parent_slug = 'celebration', name_en = 'FIRST BIRTHDAY', status = 'coming_soon', sort_order = 10 where slug = 'birthday';
update public.event_types set status = 'hidden', sort_order = 900 where slug = 'other';

-- ── 3. 상위 직군 12개와 세부 직군 ──────────────────────────────────────────────
insert into public.provider_categories (slug, name, name_en, description, icon, sort_order) values
  ('planning', '진행·기획', 'HOST & PLANNING', '행사를 이끌고 준비하는 사람', 'mic', 10),
  ('media', '사진·영상', 'PHOTO & FILM', '순간을 남기는 촬영과 편집', 'camera', 20),
  ('entertainment', '공연·엔터테인먼트', 'ENTERTAINMENT', '축가, 연주, 공연', 'music', 30),
  ('styling', '공간·스타일링', 'STYLING', '꽃과 장식, 공간 연출', 'flower', 40),
  ('fnb', 'F&B', 'FOOD & BEVERAGE', '음식과 음료', 'utensils', 50),
  ('talent', '인물·모델', 'TALENT', '모델과 출연자', 'user', 60),
  ('travel', '여행·체험', 'TRAVEL & CLASS', '여행과 체험 프로그램', 'compass', 70),
  ('goods', '상품·제작', 'GOODS', '답례품, 인쇄물, 맞춤 제작', 'gift', 80),
  ('equipment', '시설·장비', 'EQUIPMENT', '음향, 조명, 무대 장비', 'speaker', 90),
  ('venue', '웨딩홀·공간', 'VENUE', '예식장과 행사 공간', 'building', 100),
  ('dress', '드레스·의상', 'DRESS', '드레스, 턱시도, 한복', 'shirt', 110),
  ('beauty', '헤어·메이크업', 'HAIR & MAKEUP', '헤어와 메이크업', 'sparkles', 120);

-- 기존 분야는 주소 이름(slug)을 그대로 두고 상위 직군만 붙인다. 이름은 관리자가 바꾸지 않은 경우에만 다듬는다
update public.provider_categories c set parent_slug = m.parent, sort_order = m.ord, status = coalesce(m.status, c.status),
       name = case when c.name = m.old_name then m.new_name else c.name end,
       description = case when c.name = m.old_name then m.descr else c.description end
  from (values
    ('emcee', 'planning', 10, null, '웨딩 사회자', '사회자', '진행 스타일과 실제 영상으로 고르는 사회자'),
    ('planner', 'planning', 30, null, '웨딩플래너', '웨딩 플래너', '경력과 진행 사례로 고르는 플래너'),
    ('event_planner', 'planning', 40, null, '행사 기획·연출', '행사 기획자', '기획부터 현장 운영까지 맡는 기획자'),
    ('singer', 'entertainment', 10, null, '축가·공연', '축가 가수', '레퍼토리와 공연 영상으로 고르는 축가 가수'),
    ('performance', 'entertainment', 20, null, '공연·연주', '뮤지션', '연주 영상과 편성으로 고르는 연주자'),
    ('studio', 'media', 50, null, '웨딩 스튜디오', '웨딩 스튜디오', '촬영 콘셉트와 공간으로 고르는 스튜디오'),
    -- 아래는 여러 세부 직군으로 나뉘어 새로 고르지 않는다. 이미 등록한 메이트와 상품은 그대로 보인다
    ('mc', 'planning', 900, 'hidden', '', '', ''),
    ('photo_video', 'media', 900, 'hidden', '', '', ''),
    ('decoration', 'styling', 900, 'hidden', '', '', ''),
    ('sound_light', 'equipment', 900, 'hidden', '', '', ''),
    ('party', 'planning', 910, 'hidden', '', '', ''),
    ('etc', 'planning', 920, 'hidden', '', '', '')
  ) as m (slug, parent, ord, status, old_name, new_name, descr)
 where c.slug = m.slug;

insert into public.provider_categories (slug, parent_slug, name, sort_order, extra_docs) values
  ('announcer', 'planning', '아나운서', 20, ''), ('producer', 'planning', '프로듀서', 50, ''),
  ('event_staff', 'planning', '진행 스태프·의전', 60, ''), ('interpreter', 'planning', '통역', 70, ''),
  ('photographer', 'media', '사진작가', 10, ''), ('videographer', 'media', '영상작가', 20, ''),
  ('video_editor', 'media', '영상 편집자', 30, ''), ('content_creator', 'media', '콘텐츠 제작자', 40, ''),
  ('dj', 'entertainment', 'DJ', 30, ''), ('performer', 'entertainment', '퍼포머', 40, ''), ('magician', 'entertainment', '마술사', 50, ''),
  ('florist', 'styling', '플로리스트', 10, ''), ('space_designer', 'styling', '공간 디자이너', 20, ''), ('decorator', 'styling', '데코레이터', 30, ''),
  ('catering', 'fnb', '케이터링', 10, '음식을 만들거나 파는 데 필요한 신고·허가 서류를 추가로 확인할 수 있어요'),
  ('private_chef', 'fnb', '출장 셰프', 20, '음식을 만들거나 파는 데 필요한 신고·허가 서류를 추가로 확인할 수 있어요'),
  ('bartender', 'fnb', '바텐더', 30, '음료·주류 제공에 필요한 신고·허가 서류를 추가로 확인할 수 있어요'),
  ('dessert', 'fnb', '디저트', 40, '음식을 만들거나 파는 데 필요한 신고·허가 서류를 추가로 확인할 수 있어요'),
  ('model', 'talent', '모델', 10, ''), ('influencer', 'talent', '인플루언서', 20, ''), ('artist', 'talent', '아티스트', 30, ''),
  ('travel_planner', 'travel', '여행 기획자', 10, '여행 상품 판매에 필요한 등록 서류를 추가로 확인할 수 있어요'),
  ('guide', 'travel', '가이드', 20, '여행 안내에 필요한 자격·등록 서류를 추가로 확인할 수 있어요'),
  ('instructor', 'travel', '강사', 30, ''), ('creator', 'travel', '크리에이터', 40, ''),
  ('return_gift', 'goods', '답례품', 10, ''), ('custom_goods', 'goods', '굿즈', 20, ''), ('printing', 'goods', '청첩장·인쇄물', 30, ''),
  ('custom_made', 'goods', '맞춤 제작', 40, ''), ('jewelry', 'goods', '예물·주얼리', 50, ''),
  ('sound', 'equipment', '음향', 10, ''), ('lighting', 'equipment', '조명', 20, ''), ('stage', 'equipment', '무대', 30, ''),
  ('led', 'equipment', 'LED', 40, ''), ('filming_gear', 'equipment', '촬영 장비', 50, ''), ('installation', 'equipment', '시공·설치', 60, ''),
  ('wedding_hall', 'venue', '웨딩홀', 10, ''), ('small_wedding', 'venue', '스몰·야외 웨딩', 20, ''), ('party_room', 'venue', '파티룸·루프탑', 30, ''),
  ('meeting_room', 'venue', '회의·세미나실', 40, ''), ('studio_rental', 'venue', '스튜디오 대관', 50, ''),
  ('stay', 'venue', '숙박·독채', 60, '숙박 영업에 필요한 신고 서류를 추가로 확인할 수 있어요'),
  ('wedding_dress', 'dress', '웨딩드레스', 10, ''), ('tuxedo', 'dress', '턱시도', 20, ''), ('hanbok', 'dress', '한복', 30, ''), ('event_costume', 'dress', '행사 의상', 40, ''),
  ('makeup', 'beauty', '메이크업', 10, ''), ('hair', 'beauty', '헤어', 20, ''), ('onsite_beauty', 'beauty', '출장 헤어·메이크업', 30, '');

-- ── 4. 다중 연결 표 ───────────────────────────────────────────────────────────
create table public.provider_services (
  user_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  category_slug text not null references public.provider_categories (slug),
  created_at timestamptz not null default now(),
  primary key (user_id, category_slug)
);
create table public.provider_event_types (
  user_id uuid not null references public.provider_profiles (user_id) on delete cascade,
  event_slug text not null references public.event_types (slug),
  created_at timestamptz not null default now(),
  primary key (user_id, event_slug)
);
create table public.product_version_services (
  version_id uuid not null references public.product_versions (id) on delete cascade,
  category_slug text not null references public.provider_categories (slug),
  primary key (version_id, category_slug)
);
create table public.product_version_events (
  version_id uuid not null references public.product_versions (id) on delete cascade,
  event_slug text not null references public.event_types (slug),
  primary key (version_id, event_slug)
);
create index provider_services_category on public.provider_services (category_slug);
create index provider_event_types_event on public.provider_event_types (event_slug);
create index product_version_services_category on public.product_version_services (category_slug);
create index product_version_events_event on public.product_version_events (event_slug);
alter table public.provider_services enable row level security;
alter table public.provider_event_types enable row level security;
alter table public.product_version_services enable row level security;
alter table public.product_version_events enable row level security;
revoke all on public.provider_services, public.provider_event_types, public.product_version_services, public.product_version_events from public, anon, authenticated;

alter table public.provider_applications
  add column service_slugs text[] not null default '{}',
  add column event_slugs text[] not null default '{}';

-- 나뉜 옛 분야 → 새 세부 직군
create function private.split_category(p_slug text)
returns setof text language sql immutable set search_path = '' as $$
  select p_slug
  union select unnest(case p_slug when 'mc' then array['emcee'] when 'photo_video' then array['photographer', 'videographer']
                                  when 'decoration' then array['florist', 'decorator'] when 'sound_light' then array['sound', 'lighting'] else '{}'::text[] end)
$$;
insert into public.provider_services (user_id, category_slug) select user_id, private.split_category(category_slug) from public.provider_profiles on conflict do nothing;
insert into public.product_version_services (version_id, category_slug)
  select v.id, private.split_category(p.category_slug) from public.product_versions v join public.products p on p.id = v.product_id on conflict do nothing;
insert into public.product_version_events (version_id, event_slug) select id, event_type_slug from public.product_versions where event_type_slug is not null;
insert into public.provider_event_types (user_id, event_slug)
  select distinct p.provider_id, v.event_type_slug from public.product_versions v join public.products p on p.id = v.product_id where v.event_type_slug is not null;
drop function private.split_category(text);

-- 대표 값은 항상 연결 표에 들어 있게 한다
create function private.sync_provider_service()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.provider_services (user_id, category_slug) values (new.user_id, new.category_slug) on conflict do nothing;
  return null;
end;
$$;
create trigger provider_profiles_sync_service after insert or update of category_slug on public.provider_profiles
  for each row execute function private.sync_provider_service();

create function private.sync_product_version_links()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.product_version_services (version_id, category_slug)
      select new.id, category_slug from public.products where id = new.product_id on conflict do nothing;
  elsif new.event_type_slug is not distinct from old.event_type_slug then
    return null;
  else
    delete from public.product_version_events where version_id = new.id and event_slug = old.event_type_slug;
  end if;
  if new.event_type_slug is not null then
    insert into public.product_version_events (version_id, event_slug) values (new.id, new.event_type_slug) on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger product_versions_sync_links after insert or update of event_type_slug on public.product_versions
  for each row execute function private.sync_product_version_links();

-- 심사 중이거나 확정된 상품은 연결도 바꿀 수 없다 (심사 뒤 몰래 카테고리를 바꾸는 일 방지)
create function private.guard_product_version_links()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.product_versions where id = case when tg_op = 'DELETE' then old.version_id else new.version_id end
                and status not in ('draft', 'revision_requested')) then
    raise exception '심사 중이거나 확정된 상품 버전은 카테고리를 바꿀 수 없습니다' using errcode = '22023';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger product_version_services_guard before insert or update or delete on public.product_version_services
  for each row execute function private.guard_product_version_links();
create trigger product_version_events_guard before insert or update or delete on public.product_version_events
  for each row execute function private.guard_product_version_links();

-- ── 5. 공통 판단 함수 ─────────────────────────────────────────────────────────
-- 고객이 지금 고를 수 있는 행사·직군 (상위가 닫혀 있으면 하위도 닫힘)
create function private.event_open(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.event_types e left join public.event_types g on g.slug = e.parent_slug
                  where e.slug = p_slug and e.status = 'open' and (g.slug is null or g.status = 'open'))
$$;
create function private.service_open(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.provider_categories c join public.provider_categories g on g.slug = c.parent_slug
                  where c.slug = p_slug and c.status = 'open' and g.status = 'open')
$$;
-- 메이트가 미리 고를 수 있는 것: 준비 중도 된다 (문을 열기 전에 상품을 모으기 위해). 숨김만 안 된다
create function private.event_selectable(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.event_types e left join public.event_types g on g.slug = e.parent_slug
                  where e.slug = p_slug and e.status <> 'hidden' and (g.slug is null or g.status <> 'hidden'))
$$;
create function private.service_selectable(p_slug text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.provider_categories c join public.provider_categories g on g.slug = c.parent_slug
                  where c.slug = p_slug and c.status <> 'hidden' and g.status <> 'hidden')
$$;
-- 상위를 고르면 하위까지 함께 찾는다
create function private.service_family(p_slug text)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_agg(slug) from public.provider_categories where slug = p_slug or parent_slug = p_slug
$$;
create function private.event_family(p_slug text)
returns text[] language sql stable security definer set search_path = '' as $$
  select array_agg(slug) from public.event_types where slug = p_slug or parent_slug = p_slug
$$;
-- 고른 목록 다듬기: 빈 값·중복 제거, 개수·유효성 확인. p_keep 은 이미 갖고 있던 값(지금 숨겨졌어도 유지 가능)
create function private.clean_services(p_slugs text[], p_max integer, p_keep text[] default '{}')
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare v text[];
begin
  select coalesce(array_agg(distinct btrim(s)), '{}') into v from unnest(coalesce(p_slugs, '{}')) s where btrim(coalesce(s, '')) <> '';
  if cardinality(v) > p_max then raise exception '직군은 최대 %개까지 고를 수 있어요', p_max using errcode = '22023'; end if;
  if exists (select 1 from unnest(v) s where s <> all (coalesce(p_keep, '{}')) and not private.service_selectable(s)) then
    raise exception '고를 수 없는 직군이 있어요. 다시 골라 주세요' using errcode = '22023';
  end if;
  return v;
end;
$$;
create function private.clean_events(p_slugs text[], p_keep text[] default '{}')
returns text[] language plpgsql stable security definer set search_path = '' as $$
declare v text[];
begin
  select coalesce(array_agg(distinct btrim(s)), '{}') into v from unnest(coalesce(p_slugs, '{}')) s where btrim(coalesce(s, '')) <> '';
  if cardinality(v) > 20 then raise exception '행사는 최대 20개까지 고를 수 있어요' using errcode = '22023'; end if;
  if exists (select 1 from unnest(v) s where s <> all (coalesce(p_keep, '{}')) and not private.event_selectable(s)) then
    raise exception '고를 수 없는 행사가 있어요. 다시 골라 주세요' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- ── 6. 조회 ──────────────────────────────────────────────────────────────────
-- 화면이 쓰는 분류표. 상태는 상위까지 반영한 값이다. 숨긴 분류는 이미 쓰는 메이트가 있을 때만 이름을 알려 준다
create function public.public_category_tree()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'events', (select coalesce(jsonb_agg(jsonb_build_object('slug', e.slug, 'parent_slug', e.parent_slug, 'name', e.name, 'name_en', e.name_en,
                 'description', e.description, 'icon', e.icon, 'image_path', e.image_path, 'status', x.status) order by e.sort_order, e.slug), '[]'::jsonb)
                 from public.event_types e left join public.event_types g on g.slug = e.parent_slug
                 cross join lateral (select case when 'hidden' in (e.status, g.status) then 'hidden' when 'coming_soon' in (e.status, g.status) then 'coming_soon' else 'open' end as status) x
                where x.status <> 'hidden' or exists (select 1 from public.product_version_events u where u.event_slug = e.slug)),
    'services', (select coalesce(jsonb_agg(jsonb_build_object('slug', c.slug, 'parent_slug', c.parent_slug, 'name', c.name, 'name_en', c.name_en,
                 'description', c.description, 'icon', c.icon, 'image_path', c.image_path, 'extra_docs', c.extra_docs, 'status', x.status) order by c.sort_order, c.slug), '[]'::jsonb)
                 from public.provider_categories c left join public.provider_categories g on g.slug = c.parent_slug
                 cross join lateral (select case when 'hidden' in (c.status, g.status) then 'hidden' when 'coming_soon' in (c.status, g.status) then 'coming_soon' else 'open' end as status) x
                where x.status <> 'hidden' or exists (select 1 from public.provider_services u where u.category_slug = c.slug)))
$$;

create function public.my_provider_categories()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('primary', pp.category_slug,
           'services', (select coalesce(jsonb_agg(s.category_slug order by c.sort_order, c.slug), '[]'::jsonb) from public.provider_services s join public.provider_categories c on c.slug = s.category_slug where s.user_id = pp.user_id),
           'events', (select coalesce(jsonb_agg(s.event_slug order by e.sort_order, e.slug), '[]'::jsonb) from public.provider_event_types s join public.event_types e on e.slug = s.event_slug where s.user_id = pp.user_id))
    from public.provider_profiles pp where pp.user_id = auth.uid()
$$;

-- 활동 행사는 메이트가 직접 고친다. 직군은 확인 서류가 달라질 수 있어 운영팀이 고친다
create function public.provider_set_event_types(p_events text[])
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_old text[];
  v text[];
begin
  if v_user is null then raise exception '로그인이 필요합니다' using errcode = '42501'; end if;
  perform 1 from public.provider_profiles where user_id = v_user and status = 'approved' for update;
  if not found then raise exception '활동 중인 메이트만 바꿀 수 있어요' using errcode = '42501'; end if;
  select coalesce(array_agg(event_slug order by event_slug), '{}') into v_old from public.provider_event_types where user_id = v_user;
  v := private.clean_events(p_events, v_old);
  if cardinality(v) < 1 then raise exception '활동할 행사를 하나 이상 골라 주세요' using errcode = '22023'; end if;
  delete from public.provider_event_types where user_id = v_user and event_slug <> all (v);
  insert into public.provider_event_types (user_id, event_slug) select v_user, s from unnest(v) s on conflict do nothing;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (v_user, 'member', 'provider.event_types', 'provider', v_user, jsonb_build_object('events', to_jsonb(v_old)), jsonb_build_object('events', to_jsonb(v)));
  return cardinality(v);
end;
$$;

-- ── 7. 관리자 ─────────────────────────────────────────────────────────────────
create function public.admin_category_tree()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return jsonb_build_object(
    'events', (select jsonb_agg(to_jsonb(e) || jsonb_build_object(
                  'mate_count', (select count(distinct user_id) from public.provider_event_types where event_slug = any (private.event_family(e.slug))),
                  'product_count', (select count(*) from public.products p where p.status = 'active' and exists (select 1 from public.product_version_events l
                                       where l.version_id = p.published_version_id and l.event_slug = any (private.event_family(e.slug))))) order by e.sort_order, e.slug) from public.event_types e),
    'services', (select jsonb_agg(to_jsonb(c) || jsonb_build_object(
                  'mate_count', (select count(distinct user_id) from public.provider_services where category_slug = any (private.service_family(c.slug))),
                  'product_count', (select count(*) from public.products p where p.status = 'active' and exists (select 1 from public.product_version_services l
                                       where l.version_id = p.published_version_id and l.category_slug = any (private.service_family(c.slug))))) order by c.sort_order, c.slug) from public.provider_categories c));
end;
$$;

create function public.admin_upsert_category(p_kind text, p_slug text, p_parent text, p_name text, p_name_en text, p_description text, p_icon text,
                                             p_image_path text, p_sort_order integer, p_status text, p_extra_docs text default '', p_is_new boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_en text := btrim(coalesce(p_name_en, ''));
  v_desc text := btrim(coalesce(p_description, ''));
  v_docs text := btrim(coalesce(p_extra_docs, ''));
  v_parent text := nullif(btrim(coalesce(p_parent, '')), '');
  v_image text := nullif(btrim(coalesce(p_image_path, '')), '');
  v_before jsonb;
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  if p_kind is null or p_kind not in ('event', 'service') then raise exception '행사와 직군 중 하나여야 해요' using errcode = '22023'; end if;
  if p_slug is null or p_slug !~ '^[a-z_]{2,30}$' then raise exception '주소 이름은 영문 소문자와 밑줄 2~30자로 적어 주세요' using errcode = '22023'; end if;
  if char_length(v_name) not between 2 and 20 then raise exception '이름은 2~20자로 적어 주세요' using errcode = '22023'; end if;
  if char_length(v_en) > 40 then raise exception '영문 이름은 40자까지 적을 수 있어요' using errcode = '22023'; end if;
  if char_length(v_desc) > 80 then raise exception '설명은 80자까지 적을 수 있어요' using errcode = '22023'; end if;
  if char_length(v_docs) > 100 then raise exception '추가 서류 안내는 100자까지 적을 수 있어요' using errcode = '22023'; end if;
  if coalesce(p_icon, '') !~ '^[a-z-]{0,30}$' then raise exception '아이콘을 다시 골라 주세요' using errcode = '22023'; end if;
  if v_image is not null and v_image !~ '^(event|service)/[a-z_]{2,30}/[A-Za-z0-9-]{8,60}\.(jpg|jpeg|png|webp)$' then raise exception '사진을 다시 올려 주세요' using errcode = '22023'; end if;
  if p_sort_order is null or p_sort_order not between 0 and 9999 then raise exception '순서는 0~9999 숫자로 적어 주세요' using errcode = '22023'; end if;
  if p_status is null or p_status not in ('open', 'coming_soon', 'hidden') then raise exception '공개 상태를 골라 주세요' using errcode = '22023'; end if;
  if p_kind = 'event' then
    select to_jsonb(c) into v_before from public.event_types c where c.slug = p_slug for update;
  else
    select to_jsonb(c) into v_before from public.provider_categories c where c.slug = p_slug for update;
  end if;
  if v_before is not null and p_is_new then raise exception '이미 쓰는 주소 이름이에요' using errcode = '22023'; end if;
  if v_before is null and not p_is_new then raise exception '카테고리를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  begin
    if p_kind = 'event' then
      insert into public.event_types (slug, parent_slug, name, name_en, description, icon, image_path, sort_order, status, is_active)
      values (p_slug, v_parent, v_name, v_en, v_desc, coalesce(p_icon, ''), v_image, p_sort_order, p_status, p_status = 'open')
      on conflict (slug) do update set parent_slug = excluded.parent_slug, name = excluded.name, name_en = excluded.name_en, description = excluded.description,
        icon = excluded.icon, image_path = excluded.image_path, sort_order = excluded.sort_order, status = excluded.status;
    else
      if v_parent is null and exists (select 1 from public.provider_services where category_slug = p_slug) then
        raise exception '메이트가 쓰는 세부 직군은 상위 직군으로 바꿀 수 없어요' using errcode = '22023';
      end if;
      insert into public.provider_categories (slug, parent_slug, name, name_en, description, icon, image_path, sort_order, status, is_active, extra_docs)
      values (p_slug, v_parent, v_name, v_en, v_desc, coalesce(p_icon, ''), v_image, p_sort_order, p_status, p_status = 'open', v_docs)
      on conflict (slug) do update set parent_slug = excluded.parent_slug, name = excluded.name, name_en = excluded.name_en, description = excluded.description,
        icon = excluded.icon, image_path = excluded.image_path, sort_order = excluded.sort_order, status = excluded.status, extra_docs = excluded.extra_docs;
    end if;
  exception when foreign_key_violation then
    raise exception '상위 카테고리를 찾을 수 없습니다' using errcode = '22023';
  end;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (auth.uid(), 'admin', 'category.save', p_kind || '_category', null, v_before,
          jsonb_build_object('slug', p_slug, 'parent', v_parent, 'name', v_name, 'sort_order', p_sort_order, 'status', p_status));
end;
$$;

create function public.admin_provider_categories(p_user uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  return (select jsonb_build_object('primary', pp.category_slug,
            'services', (select coalesce(jsonb_agg(category_slug order by category_slug), '[]'::jsonb) from public.provider_services where user_id = pp.user_id),
            'events', (select coalesce(jsonb_agg(event_slug order by event_slug), '[]'::jsonb) from public.provider_event_types where user_id = pp.user_id))
            from public.provider_profiles pp where pp.user_id = p_user);
end;
$$;

create function public.admin_set_provider_categories(p_user uuid, p_services text[], p_events text[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  pp public.provider_profiles;
  v_old jsonb;
  v_s text[];
  v_e text[];
begin
  if not private.is_admin() then raise exception 'forbidden: 관리자(2단계 인증) 권한이 필요합니다' using errcode = '42501'; end if;
  select * into pp from public.provider_profiles where user_id = p_user for update;
  if not found then raise exception '메이트를 찾을 수 없습니다' using errcode = 'P0002'; end if;
  v_old := public.admin_provider_categories(p_user);
  v_s := private.clean_services(array_append(p_services, pp.category_slug), 10, array(select jsonb_array_elements_text(v_old -> 'services')));
  v_e := private.clean_events(p_events, array(select jsonb_array_elements_text(v_old -> 'events')));
  delete from public.provider_services where user_id = p_user and category_slug <> all (v_s);
  insert into public.provider_services (user_id, category_slug) select p_user, s from unnest(v_s) s on conflict do nothing;
  delete from public.provider_event_types where user_id = p_user and event_slug <> all (v_e);
  insert into public.provider_event_types (user_id, event_slug) select p_user, s from unnest(v_e) s on conflict do nothing;
  perform private.notify(p_user, 'provider.categories_changed', '활동 분야가 바뀌었어요', '운영팀이 직군과 활동 행사를 고쳤어요. 메이트 공간에서 확인해 주세요.', '/provider');
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, before, after)
  values (auth.uid(), 'admin', 'provider.categories', 'provider', p_user, v_old, jsonb_build_object('primary', pp.category_slug, 'services', to_jsonb(v_s), 'events', to_jsonb(v_e)));
end;
$$;

-- 카테고리 사진: 누구나 보고 관리자(2단계 인증)만 올린다
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('category-images', 'category-images', true, 5242880, '{image/jpeg,image/png,image/webp}') on conflict (id) do nothing;
create policy category_images_insert_admin on storage.objects for insert to authenticated
  with check (bucket_id = 'category-images' and (select private.is_admin()));
create policy category_images_select_admin on storage.objects for select to authenticated
  using (bucket_id = 'category-images' and (select private.is_admin()));

-- ── 8. 기존 함수 확장 (인자가 늘어난 함수는 기본값이 있어 이전 화면도 그대로 부를 수 있다) ──────────
CREATE OR REPLACE FUNCTION public.list_event_types()
 RETURNS TABLE(slug text, name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.slug, e.name from public.event_types e where private.event_open(e.slug) order by e.sort_order, e.slug
$function$;

drop function public.save_provider_application(text,text,text,text,text,text[],text[],text,text,text,text,boolean);
CREATE OR REPLACE FUNCTION public.save_provider_application(p_category text, p_display_name text, p_headline text, p_bio text, p_career text, p_regions text[], p_style_tags text[], p_portfolio_url text, p_video_url text, p_instagram text, p_service_intro text, p_consent boolean, p_services text[] DEFAULT NULL::text[], p_events text[] DEFAULT NULL::text[])
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  a record;
  v_id uuid;
  v_category text := nullif(btrim(coalesce(p_category, '')), '');
  v_services text[];
  v_events text[];
begin
  if v_user is null or not private.is_active_member() then
    raise exception '로그인이 필요합니다' using errcode = '42501';
  end if;
  if exists (select 1 from public.provider_profiles where user_id = v_user) then
    raise exception '이미 입점한 메이트입니다' using errcode = '22023';
  end if;
  if v_category is not null and not private.service_selectable(v_category) then
    raise exception '지원 분야를 확인해 주세요' using errcode = '22023';
  end if;
  v_services := private.clean_services(case when v_category is null then p_services else array_append(coalesce(p_services, '{}'), v_category) end, 10);
  v_events := private.clean_events(p_events);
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
    category_slug = v_category,
    service_slugs = v_services,
    event_slugs = case when p_events is null then event_slugs else v_events end,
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
      insert into public.provider_services (user_id, category_slug) select a.applicant_id, s from unnest(a.service_slugs) s on conflict do nothing;
      insert into public.provider_event_types (user_id, event_slug) select a.applicant_id, s from unnest(a.event_slugs) s on conflict do nothing;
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
      perform private.notify(a.applicant_id, 'provider.approved', '메이트 입점이 승인되었어요',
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

drop function public.provider_create_product();
CREATE OR REPLACE FUNCTION public.provider_create_product(p_category text DEFAULT NULL::text)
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
    raise exception 'forbidden: 사업자 확인이 끝난 메이트만 상품을 만들 수 있습니다' using errcode = '42501';
  end if;
  if (select count(*) from public.products where provider_id = v_user and status <> 'archived') >= 20 then
    raise exception '진행 중인 상품은 최대 20개까지 만들 수 있어요. 안 쓰는 상품은 보관해 주세요' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(coalesce(p_category, '')), ''), category_slug) into v_category from public.provider_profiles where user_id = v_user;
  if not exists (select 1 from public.provider_services where user_id = v_user and category_slug = v_category) then
    raise exception '승인받은 직군으로만 상품을 만들 수 있어요' using errcode = '22023';
  end if;
  insert into public.products (provider_id, category_slug) values (v_user, v_category) returning id into v_product;
  insert into public.product_versions (product_id, version_no) values (v_product, 1);
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product.create', 'product', v_product, jsonb_build_object('category', v_category));
  return v_product;
end;
$function$;

drop function public.provider_save_product_version(uuid,text,text,text,text,text[],integer,text,text[],text,jsonb,jsonb,text,text);
CREATE OR REPLACE FUNCTION public.provider_save_product_version(p_version_id uuid, p_title text, p_summary text, p_description text, p_event_type text, p_regions text[], p_starting_price integer, p_price_note text, p_inclusions text[], p_cancellation_policy text, p_options jsonb, p_photos jsonb, p_service_duration text DEFAULT ''::text, p_price_type text DEFAULT 'fixed'::text, p_services text[] DEFAULT NULL::text[], p_events text[] DEFAULT NULL::text[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_user uuid := auth.uid();
  v public.product_versions;
  v_regions text[];
  v_inclusions text[];
  v_item jsonb;
  v_name text;
  v_price integer;
  v_path text;
  v_services text[];
  v_events text[];
  v_main text := p_event_type;
begin
  select pv.* into v from public.product_versions pv join public.products p on p.id = pv.product_id
   where pv.id = p_version_id and p.provider_id = v_user for update of pv;
  if not found then raise exception '상품을 찾을 수 없습니다' using errcode = 'P0002'; end if;
  if v.status not in ('draft', 'revision_requested') then
    raise exception '심사 중이거나 확정된 버전은 수정할 수 없어요. 새 수정본을 만들어 주세요' using errcode = '22023';
  end if;
  if p_event_type is not null and p_event_type is distinct from v.event_type_slug and not private.event_selectable(p_event_type) then
    raise exception '없는 행사 유형입니다' using errcode = '22023';
  end if;
  if p_events is not null then
    v_events := private.clean_events(p_events, array(select event_slug from public.product_version_events where version_id = v.id));
    -- 대표 행사는 순서가 가장 앞선 행사
    select e.slug into v_main from public.event_types e where e.slug = any (v_events) order by e.parent_slug nulls first, e.sort_order, e.slug limit 1;
    if not found then v_main := null; end if;
  end if;
  if p_services is not null then
    select array_agg(distinct s) into v_services from (select btrim(x) as s from unnest(p_services) x where btrim(coalesce(x, '')) <> ''
                                                       union select category_slug from public.products where id = v.product_id) t;
    if cardinality(v_services) > 5 then raise exception '상품의 직군은 최대 5개까지예요' using errcode = '22023'; end if;
    if exists (select 1 from unnest(v_services) s where s not in (select category_slug from public.provider_services where user_id = v_user)
                  and s not in (select category_slug from public.products where id = v.product_id)) then
      raise exception '승인받은 직군만 고를 수 있어요' using errcode = '22023';
    end if;
  end if;
  if p_price_type is null or p_price_type not in ('fixed', 'consult') then
    raise exception '상품 유형이 올바르지 않습니다' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_service_duration, ''))) > 40 then
    raise exception '소요 시간은 40자까지 적을 수 있어요' using errcode = '22023';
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
    description = btrim(coalesce(p_description, '')), event_type_slug = v_main,
    regions = v_regions, starting_price = p_starting_price, price_note = btrim(coalesce(p_price_note, '')),
    inclusions = v_inclusions, cancellation_policy = btrim(coalesce(p_cancellation_policy, '')),
    service_duration = btrim(coalesce(p_service_duration, '')), price_type = p_price_type
  where id = v.id;

  if v_events is not null then
    delete from public.product_version_events where version_id = v.id and event_slug <> all (v_events);
    insert into public.product_version_events (version_id, event_slug) select v.id, s from unnest(v_events) s on conflict do nothing;
  end if;
  if v_services is not null then
    delete from public.product_version_services where version_id = v.id and category_slug <> all (v_services);
    insert into public.product_version_services (version_id, category_slug) select v.id, s from unnest(v_services) s on conflict do nothing;
  end if;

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
$function$;

CREATE OR REPLACE FUNCTION public.provider_start_product_revision(p_product_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                                       starting_price, price_note, inclusions, cancellation_policy, service_duration, price_type)
  values (p.id, (select max(version_no) + 1 from public.product_versions where product_id = p.id),
          src.title, src.summary, src.description, src.event_type_slug, src.regions,
          src.starting_price, src.price_note, src.inclusions, src.cancellation_policy, src.service_duration, src.price_type)
  returning id into v_new;
  insert into public.product_version_services (version_id, category_slug)
    select v_new, category_slug from public.product_version_services where version_id = src.id on conflict do nothing;
  insert into public.product_version_events (version_id, event_slug)
    select v_new, event_slug from public.product_version_events where version_id = src.id on conflict do nothing;
  insert into public.product_version_options (version_id, position, name, extra_price, description)
    select v_new, position, name, extra_price, description from public.product_version_options where version_id = src.id;
  insert into public.product_version_photos (version_id, position, storage_path, alt)
    select v_new, position, storage_path, alt from public.product_version_photos where version_id = src.id;
  insert into public.audit_logs (actor_id, actor_kind, action, target_type, target_id, after)
  values (v_user, 'member', 'product_version.start_revision', 'product_version', v_new,
          jsonb_build_object('product_id', p.id, 'copied_from', src.id));
  return v_new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.product_version_json(p_version uuid, p_internal boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
      'slug', p.slug, 'version_no', v.version_no, 'title', v.title, 'summary', v.summary,
      'description', v.description, 'category_slug', p.category_slug, 'event_type_slug', v.event_type_slug,
      'services', coalesce((select jsonb_agg(jsonb_build_object('slug', c.slug, 'name', c.name) order by (c.slug = p.category_slug) desc, c.sort_order)
                              from public.product_version_services l join public.provider_categories c on c.slug = l.category_slug where l.version_id = v.id), '[]'::jsonb),
      'events', coalesce((select jsonb_agg(jsonb_build_object('slug', e.slug, 'name', e.name) order by e.sort_order)
                            from public.product_version_events l join public.event_types e on e.slug = l.event_slug where l.version_id = v.id), '[]'::jsonb),
      'regions', to_jsonb(v.regions), 'starting_price', v.starting_price, 'price_note', v.price_note,
      'service_duration', v.service_duration, 'price_type', v.price_type,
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
     and (p_category is null or exists (select 1 from public.product_version_services l where l.version_id = v.id and l.category_slug = any (private.service_family(p_category))))
     and (p_event_type is null or exists (select 1 from public.product_version_events l where l.version_id = v.id and l.event_slug = any (private.event_family(p_event_type))))
     and (p_region is null or p_region = any (v.regions) or '전국' = any (v.regions))
     and (p_min_price is null or v.starting_price >= p_min_price)
     and (p_max_price is null or v.starting_price <= p_max_price)
     and (p_min_rating is null or rv.avg >= p_min_rating)
     and (p_day is null or (p_day >= (now() at time zone 'Asia/Seoul')::date and private.product_day_open(p.id, p_day)))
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

CREATE OR REPLACE FUNCTION public.public_list_products(p_category text DEFAULT NULL::text, p_event_type text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_sort text DEFAULT 'recent'::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS TABLE(slug text, title text, summary text, category_slug text, category_name text, event_type_slug text, event_type_name text, regions text[], starting_price integer, cover_path text, provider_slug text, provider_name text, published_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
     and (p_category is null or exists (select 1 from public.product_version_services l where l.version_id = v.id and l.category_slug = any (private.service_family(p_category))))
     and (p_event_type is null or exists (select 1 from public.product_version_events l where l.version_id = v.id and l.event_slug = any (private.event_family(p_event_type))))
     and (p_region is null or p_region = any (v.regions))
   order by case when p_sort = 'price_asc' then v.starting_price end asc nulls last,
            case when p_sort = 'price_desc' then v.starting_price end desc nulls last,
            v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 24), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0)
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
     and private.product_day_open(p.id, p_day)
     and (p_category is null or exists (select 1 from public.product_version_services l where l.version_id = v.id and l.category_slug = any (private.service_family(p_category))))
   order by p.category_slug, v.reviewed_at desc, p.id
   limit least(greatest(coalesce(p_limit, 30), 1), 50)
$function$;

CREATE OR REPLACE FUNCTION public.public_list_providers(p_category text DEFAULT NULL::text, p_region text DEFAULT NULL::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit int := least(greatest(coalesce(p_limit, 24), 1), 48);
  v_offset int := least(greatest(coalesce(p_offset, 0), 0), 2000);
begin
  if p_category is not null and p_category !~ '^[a-z0-9_-]{1,40}$' then return '[]'::jsonb; end if;
  if p_region is not null and char_length(p_region) > 20 then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(x.j order by x.ord1 desc, x.ord2 desc)
      from (
        select jsonb_build_object(
                 'slug', pp.slug, 'name', pp.display_name, 'headline', pp.headline,
                 'category_slug', pp.category_slug,
                 'category_name', (select c.name from public.provider_categories c where c.slug = pp.category_slug),
                 'regions', to_jsonb(pp.regions),
                 'cover', (select i.url from public.provider_portfolio_items i where i.provider_id = pp.user_id and i.kind = 'photo' order by i.sort_order, i.created_at limit 1),
                 'cover_path', (select f.storage_path from public.products p
                                   join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                   join public.product_version_photos f on f.version_id = v.id
                                  where p.provider_id = pp.user_id and p.status = 'active' order by v.reviewed_at desc, f.position limit 1),
                 'starting_price', (select min(v.starting_price) from public.products p
                                      join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                     where p.provider_id = pp.user_id and p.status = 'active'),
                 'review_count', (select count(*) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden),
                 'avg', (select round(avg(r.rating)::numeric, 1) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden)
               ) as j,
               (select count(*) from public.product_reviews r where r.provider_id = pp.user_id and not r.is_hidden) as ord1,
               extract(epoch from pp.created_at) as ord2
          from public.provider_profiles pp
         where private.provider_is_listable(pp.user_id)
           and (p_category is null or exists (select 1 from public.provider_services l where l.user_id = pp.user_id and l.category_slug = any (private.service_family(p_category))))
           and (p_region is null or p_region = any (pp.regions))
         order by 2 desc, 3 desc
         limit v_limit offset v_offset
      ) x
  ), '[]'::jsonb);
end;
$function$;

CREATE OR REPLACE FUNCTION public.public_get_provider(p_slug text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  pp public.provider_profiles;
begin
  if p_slug is null or p_slug !~ '^[A-Za-z0-9_-]{1,40}$' then return null; end if;
  select * into pp from public.provider_profiles where slug = p_slug;
  if not found or not private.provider_is_listable(pp.user_id) then return null; end if;
  return jsonb_build_object(
    'slug', pp.slug, 'name', pp.display_name, 'headline', pp.headline, 'bio', pp.bio, 'career', pp.career,
    'regions', to_jsonb(pp.regions), 'style_tags', to_jsonb(pp.style_tags), 'verification_level', pp.verification_level,
    'category_name', (select name from public.provider_categories where slug = pp.category_slug),
    'services', (select coalesce(jsonb_agg(c.name order by (c.slug = pp.category_slug) desc, c.sort_order), '[]'::jsonb)
                   from public.provider_services l join public.provider_categories c on c.slug = l.category_slug
                  where l.user_id = pp.user_id and (c.status <> 'hidden' or c.slug = pp.category_slug)),
    'events', (select coalesce(jsonb_agg(e.name order by e.sort_order), '[]'::jsonb)
                 from public.provider_event_types l join public.event_types e on e.slug = l.event_slug where l.user_id = pp.user_id and e.status <> 'hidden'),
    'member_since', pp.created_at,
    'trust', jsonb_build_object(
      'completed', (select count(*) from public.product_reservations
                     where provider_id = pp.user_id and status = 'accepted' and event_day < (now() at time zone 'Asia/Seoul')::date),
      'review_count', (select count(*) from public.product_reviews where provider_id = pp.user_id and not is_hidden),
      'avg', (select round(avg(rating)::numeric, 1) from public.product_reviews where provider_id = pp.user_id and not is_hidden)),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'url', i.url, 'title', i.title, 'caption', i.caption) order by i.sort_order, i.created_at)
                             from public.provider_portfolio_items i where i.provider_id = pp.user_id), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('path', x.path, 'alt', x.alt)) from (
                          select f.storage_path as path, f.alt
                            from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                            join public.product_version_photos f on f.version_id = v.id
                           where p.provider_id = pp.user_id and p.status = 'active' order by v.reviewed_at desc, f.position limit 12) x), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'summary', x.summary, 'starting_price', x.starting_price,
                                                              'price_type', x.price_type, 'cover_path', x.cover_path) order by x.reviewed_at desc)
                            from (select p.slug, v.title, v.summary, v.starting_price, v.price_type, v.reviewed_at,
                                         (select f.storage_path from public.product_version_photos f where f.version_id = v.id order by f.position limit 1) as cover_path
                                    from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                   where p.provider_id = pp.user_id and p.status = 'active' limit 50) x), '[]'::jsonb));
end;
$function$;

-- 행사 구성: 이 상품이 고객이 고른 직군 가운데 무엇을 맡는가. 팀원 한 명은 한 가지 일만 맡은 것으로 본다. 맡을 일이 없는 팀원이 있으면 null (추천하지 않음)
create function private.product_covers(p_product uuid, p_version uuid, p_categories text[])
returns text[] language sql stable security definer set search_path = '' as $$
  with m as (
    select t.member_id, (select l.category_slug from public.provider_services l join public.provider_profiles mp on mp.user_id = l.user_id
             join public.provider_categories k on k.slug = l.category_slug
            where l.user_id = t.member_id and l.category_slug = any (p_categories)
            order by (l.category_slug = mp.category_slug) desc, k.sort_order limit 1) as c
      from public.product_team_members t where t.product_id = p_product and t.status = 'accepted' and private.provider_is_listable(t.member_id))
  select case when exists (select 1 from m where c is null) then null else
    (select array_agg(distinct s) from (
       select l.category_slug as s from public.product_version_services l where l.version_id = p_version and l.category_slug = any (p_categories)
       union select c from m) x) end
$$;
CREATE OR REPLACE FUNCTION private.plan_candidates(p_event_type text, p_day date, p_region text, p_categories text[], p_styles text[])
 RETURNS TABLE(product_id uuid, provider_id uuid, slug text, covers text[], version_id uuid, starting_price integer, style_hits integer, review_count bigint, rating_avg numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select z.product_id, z.provider_id, z.slug, z.covers, z.version_id, z.starting_price, z.style_hits, z.cnt, z.avg from (
    select x.*, row_number() over (partition by x.category_slug order by x.style_hits desc, x.avg desc nulls last, x.starting_price, x.product_id) as rn from (
      select p.id as product_id, p.provider_id, p.slug, p.category_slug, private.product_covers(p.id, v.id, p_categories) as covers, v.id as version_id, v.starting_price, rv.cnt, rv.avg,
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
         and exists (select 1 from public.product_version_services l where l.version_id = v.id and l.category_slug = any (p_categories))
         and (p_region = any (v.regions) or '전국' = any (v.regions))
         and (v.event_type_slug is null or exists (select 1 from public.product_version_events l where l.version_id = v.id and l.event_slug = any (private.event_family(p_event_type))))
         and v.starting_price is not null
         and p_day >= (now() at time zone 'Asia/Seoul')::date
         and private.product_day_open(p.id, p_day)
    ) x where x.covers is not null
  ) z where z.rn <= 12
$function$;

CREATE OR REPLACE FUNCTION public.customer_save_event_plan(p_event_type text, p_day date, p_region text, p_categories text[], p_items jsonb, p_budget integer DEFAULT NULL::integer, p_venue text DEFAULT ''::text, p_styles text[] DEFAULT '{}'::text[], p_note text DEFAULT ''::text, p_ask_providers boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  if not private.event_open(p_event_type) then raise exception '행사 종류를 골라 주세요' using errcode = '22023'; end if;
  if p_day is null or p_day < v_today or p_day > v_today + 365 then raise exception '오늘부터 1년 안의 날짜를 골라 주세요' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_region, ''))) not between 1 and 20 then raise exception '지역을 골라 주세요' using errcode = '22023'; end if;
  select coalesce(array_agg(distinct c), '{}') into v_cats from unnest(coalesce(p_categories, '{}')) c;
  if cardinality(v_cats) not between 1 and 5 or exists (select 1 from unnest(v_cats) s where not private.service_open(s)) then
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
$function$;

-- ── 9. 권한 ──────────────────────────────────────────────────────────────────
revoke all on function private.guard_category(), private.sync_provider_service(), private.sync_product_version_links(), private.guard_product_version_links(),
  private.event_open(text), private.service_open(text), private.event_selectable(text), private.service_selectable(text), private.service_family(text), private.event_family(text),
  private.clean_services(text[], integer, text[]), private.clean_events(text[], text[]), private.product_covers(uuid, uuid, text[]) from public, anon, authenticated;
revoke all on function public.public_category_tree(), public.my_provider_categories(), public.provider_set_event_types(text[]), public.admin_category_tree(),
  public.admin_upsert_category(text, text, text, text, text, text, text, text, integer, text, text, boolean), public.admin_provider_categories(uuid),
  public.admin_set_provider_categories(uuid, text[], text[]),
  public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean, text[], text[]),
  public.provider_create_product(text),
  public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text, text[], text[])
  from public, anon, authenticated;
grant execute on function public.public_category_tree() to anon, authenticated;
grant execute on function public.my_provider_categories(), public.provider_set_event_types(text[]), public.admin_category_tree(),
  public.admin_upsert_category(text, text, text, text, text, text, text, text, integer, text, text, boolean), public.admin_provider_categories(uuid),
  public.admin_set_provider_categories(uuid, text[], text[]),
  public.save_provider_application(text, text, text, text, text, text[], text[], text, text, text, text, boolean, text[], text[]),
  public.provider_create_product(text),
  public.provider_save_product_version(uuid, text, text, text, text, text[], integer, text, text[], text, jsonb, jsonb, text, text, text[], text[])
  to authenticated;
