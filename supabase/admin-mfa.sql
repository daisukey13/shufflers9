-- 管理者の2段階認証をデータベースでも必須にする
--
-- 管理者（players.is_admin = true）は、2段階認証（認証アプリの6桁の数字）を済ませた
-- ログイン（アクセストークンの aal が 'aal2'）でなければ、どのテーブルにも書き込めなくする。
-- 一般の会員やログインしていない人の動きは変わらない。読み取りも変わらない。
--
-- ※ 先にサイト側の2段階認証を本番に反映し、管理者全員が認証アプリを登録してから実行すること。
--    （実行後は、2段階認証を済ませていない管理者は書き込めなくなる）
-- 何度実行しても同じ結果になる。

-- ログイン中の人が管理者か
create or replace function public.is_admin_user()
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

-- 書き込みを許してよいか：管理者でなければ常に可、管理者なら2段階認証済みのときだけ可
create or replace function public.admin_mfa_ok()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2' or not public.is_admin_user();
$$;

-- 大会ライブの書き込み権限（league.sql で作ったもの）も2段階認証込みにする
create or replace function public.is_league_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_admin_user() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2';
$$;

-- RLS が有効な public のすべてのテーブルに「制限ポリシー（restrictive）」を足す。
-- 制限ポリシーは、いまある許可ポリシーに「かつ、この条件も満たすこと」を加えるだけなので、
-- いまのルールはそのまま残る。
do $$
declare
  t record;
begin
  for t in
    select c.relname as tablename
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  loop
    execute format('drop policy if exists admin_mfa_insert on public.%I', t.tablename);
    execute format('drop policy if exists admin_mfa_update on public.%I', t.tablename);
    execute format('drop policy if exists admin_mfa_delete on public.%I', t.tablename);
    execute format('create policy admin_mfa_insert on public.%I as restrictive for insert to authenticated with check ((select public.admin_mfa_ok()))', t.tablename);
    execute format('create policy admin_mfa_update on public.%I as restrictive for update to authenticated using ((select public.admin_mfa_ok())) with check ((select public.admin_mfa_ok()))', t.tablename);
    execute format('create policy admin_mfa_delete on public.%I as restrictive for delete to authenticated using ((select public.admin_mfa_ok()))', t.tablename);
  end loop;
end $$;

-- 写真・動画などのファイル置き場（Storage）も同じ
drop policy if exists admin_mfa_insert on storage.objects;
drop policy if exists admin_mfa_update on storage.objects;
drop policy if exists admin_mfa_delete on storage.objects;
create policy admin_mfa_insert on storage.objects as restrictive for insert to authenticated with check ((select public.admin_mfa_ok()));
create policy admin_mfa_update on storage.objects as restrictive for update to authenticated using ((select public.admin_mfa_ok())) with check ((select public.admin_mfa_ok()));
create policy admin_mfa_delete on storage.objects as restrictive for delete to authenticated using ((select public.admin_mfa_ok()));

-- 結果の確認：テーブルごとに、2段階認証の制限が付いたか（RLS が無効なテーブルは「RLS無効」と出る）
select
  c.relname as "テーブル",
  case when not c.relrowsecurity then 'RLS無効（要確認）'
       when exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname and p.policyname = 'admin_mfa_update') then '2段階認証の制限あり'
       else '未設定' end as "状態"
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 2 desc, 1;
