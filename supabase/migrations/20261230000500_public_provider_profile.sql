-- 고객용 사업자 공개 프로필: 소개·경력·활동 지역·포트폴리오·공개 상품·신뢰 지표(진행 건수, 후기 평균)
-- 입점 확인(provider_is_listable)된 사업자만 보인다. 연락처·사업자번호 등 비공개 정보는 포함하지 않는다. 신규 함수 1개만 추가.
create function public.public_get_provider(p_slug text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
    'member_since', pp.created_at,
    'trust', jsonb_build_object(
      'completed', (select count(*) from public.product_reservations
                     where provider_id = pp.user_id and status = 'accepted' and event_day < (now() at time zone 'Asia/Seoul')::date),
      'review_count', (select count(*) from public.product_reviews where provider_id = pp.user_id and not is_hidden),
      'avg', (select round(avg(rating)::numeric, 1) from public.product_reviews where provider_id = pp.user_id and not is_hidden)),
    'portfolio', coalesce((select jsonb_agg(jsonb_build_object('kind', i.kind, 'url', i.url, 'title', i.title, 'caption', i.caption) order by i.sort_order, i.created_at)
                             from public.provider_portfolio_items i where i.provider_id = pp.user_id), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(jsonb_build_object('slug', x.slug, 'title', x.title, 'summary', x.summary, 'starting_price', x.starting_price) order by x.reviewed_at desc)
                            from (select p.slug, v.title, v.summary, v.starting_price, v.reviewed_at
                                    from public.products p join public.product_versions v on v.id = p.published_version_id and v.status = 'approved'
                                   where p.provider_id = pp.user_id and p.status = 'active' limit 50) x), '[]'::jsonb));
end;
$$;
revoke all on function public.public_get_provider(text) from public;
grant execute on function public.public_get_provider(text) to anon, authenticated;
