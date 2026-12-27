-- =====================================================================
-- NOITE DE JOGOS EM FAMÍLIA — Schema do Supabase (PostgreSQL)
-- Cole e execute este script inteiro no SQL Editor do seu projeto Supabase.
-- =====================================================================

create table if not exists public.pistas (
  id text primary key,
  category text not null default 'Clássico',
  clues jsonb not null,
  answer text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.perguntas (
  id text primary key,
  category text not null default 'familia',
  text text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_pistas_created_at on public.pistas (created_at desc);
create index if not exists idx_perguntas_created_at on public.perguntas (created_at desc);

grant select, insert, update, delete on table public.pistas to anon, authenticated;
grant select, insert, update, delete on table public.perguntas to anon, authenticated;

alter table public.pistas enable row level security;
alter table public.perguntas enable row level security;

drop policy if exists "public_all_pistas" on public.pistas;
create policy "public_all_pistas" on public.pistas
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "public_all_perguntas" on public.perguntas;
create policy "public_all_perguntas" on public.perguntas
  for all
  to anon, authenticated
  using (true)
  with check (true);
