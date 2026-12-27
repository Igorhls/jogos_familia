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

-- Habilita Row Level Security com acesso público para o app da festa
alter table public.pistas enable row level security;
alter table public.perguntas enable row level security;

drop policy if exists "public_all_pistas" on public.pistas;
create policy "public_all_pistas" on public.pistas
  for all
  using (true)
  with check (true);

drop policy if exists "public_all_perguntas" on public.perguntas;
create policy "public_all_perguntas" on public.perguntas
  for all
  using (true)
  with check (true);

-- Observação:
-- 1) O app preenche automaticamente os 36 desafios de 3 Pistas e as 40 perguntas
--    do Tribunal na primeira vez que abrir se as tabelas estiverem vazias!
-- 2) As salas ao vivo (QR Code, votos e turnos) usam Supabase Realtime Broadcast,
--    que já vem ativo por padrão no plano gratuito do Supabase.
