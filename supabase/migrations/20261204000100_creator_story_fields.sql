-- 프로그램 상세 화면용 이야기 칸 (모두 선택 입력): 취향 한 줄, 여는 이유, 맞지 않는 분, 처음 오는 분께
alter table public.meetups
  add column taste_line text not null default '' check (char_length(taste_line) <= 80),
  add column why_open text not null default '' check (char_length(why_open) <= 500),
  add column not_fit_for text not null default '' check (char_length(not_fit_for) <= 500),
  add column first_timer_note text not null default '' check (char_length(first_timer_note) <= 500);

grant select (taste_line, why_open, not_fit_for, first_timer_note) on public.meetups to anon, authenticated;
grant insert (taste_line, why_open, not_fit_for, first_timer_note) on public.meetups to authenticated;
grant update (taste_line, why_open, not_fit_for, first_timer_note) on public.meetups to authenticated;
