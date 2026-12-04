-- =============================================================
-- 豊浦マイナースポーツリーグ：大会ライブ用のテーブルと保存場所
-- Supabase の SQL Editor に貼り付けて、一度だけ実行してください。
-- 何度実行しても壊れないように書いてあります。
-- =============================================================

-- 管理者かどうか（players.is_admin = true）
create or replace function public.is_league_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.players
    where user_id = auth.uid() and is_admin = true
  );
$$;

-- 大会（/league/実施年月日 の1件）
create table if not exists public.league_events (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique
              check (slug ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(-[0-9]+)?$'),
  event_date  date not null,
  title       text not null check (char_length(title) between 1 and 60),
  created_at  timestamptz not null default now()
);

-- 大会ごとのデータ（設定・タイマー・各試合の得点・写真と動画の記録）
-- path の例：event/config, event/timer, matches/6-P1-SB, photos/p1700000000000
create table if not exists public.league_docs (
  event_id    uuid not null references public.league_events(id) on delete cascade,
  path        text not null
              check (path ~ '^[A-Za-z0-9_.~:@+-]+(/[A-Za-z0-9_.~:@+-]+)+$'),
  data        jsonb not null,
  updated_at  timestamptz not null default now(),
  primary key (event_id, path)
);

alter table public.league_events enable row level security;
alter table public.league_docs   enable row level security;

-- 誰でも見られる／書き込めるのは管理者だけ
drop policy if exists league_events_read  on public.league_events;
drop policy if exists league_events_write on public.league_events;
create policy league_events_read  on public.league_events for select using (true);
create policy league_events_write on public.league_events for all to authenticated
  using (public.is_league_admin()) with check (public.is_league_admin());

drop policy if exists league_docs_read  on public.league_docs;
drop policy if exists league_docs_write on public.league_docs;
create policy league_docs_read  on public.league_docs for select using (true);
create policy league_docs_write on public.league_docs for all to authenticated
  using (public.is_league_admin()) with check (public.is_league_admin());

-- 得点やタイマーの変更を、開いている画面にすぐ届ける（Realtime）
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'league_docs'
  ) then
    alter publication supabase_realtime add table public.league_docs;
  end if;
end $$;

-- 写真と動画の保存場所（公開で読める・管理者だけ書き込める・1ファイル50MBまで）
insert into storage.buckets (id, name, public, file_size_limit)
values ('league-media', 'league-media', true, 52428800)
on conflict (id) do update set public = true, file_size_limit = 52428800;

drop policy if exists league_media_read   on storage.objects;
drop policy if exists league_media_insert on storage.objects;
drop policy if exists league_media_update on storage.objects;
drop policy if exists league_media_delete on storage.objects;
create policy league_media_read   on storage.objects for select
  using (bucket_id = 'league-media');
create policy league_media_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'league-media' and public.is_league_admin());
create policy league_media_update on storage.objects for update to authenticated
  using (bucket_id = 'league-media' and public.is_league_admin());
create policy league_media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'league-media' and public.is_league_admin());
