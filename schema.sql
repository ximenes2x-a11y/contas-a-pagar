-- Contas a pagar — rode uma vez no Supabase (SQL Editor) do projeto do Sistema OS.
-- Cria tabelas novas com prefixo contas_ e não mexe em nenhuma tabela existente.

-- 1) Quem pode acessar (um e-mail por linha, o mesmo do login do Supabase Auth)
create table if not exists public.contas_acesso (
  email text primary key
);
alter table public.contas_acesso enable row level security;

drop policy if exists "contas_acesso: ver o proprio" on public.contas_acesso;
create policy "contas_acesso: ver o proprio" on public.contas_acesso
  for select to authenticated
  using (lower(email) = lower(auth.jwt() ->> 'email'));

create or replace function public.contas_tem_acesso()
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.contas_acesso
    where lower(email) = lower(auth.jwt() ->> 'email')
  );
$$;

-- 2) Dívidas e gastos (cada linha gera as parcelas no app)
create table if not exists public.contas_dividas (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  cat           text not null default 'Outros',
  freq          text not null default 'mensal' check (freq in ('mensal','semanal')),
  modo          text not null default 'parcela' check (modo in ('total','parcela')),
  valor         numeric(14,2) not null check (valor > 0),
  parcelas      integer check (parcelas is null or parcelas between 1 and 520),
  inicio        date not null,
  pagas         jsonb not null default '{}'::jsonb,   -- {"0": {"em": "2026-12-10"}, ...}
  criado        date default current_date,
  atualizado_em timestamptz not null default now()
);
alter table public.contas_dividas enable row level security;

drop policy if exists "contas_dividas: acesso liberado" on public.contas_dividas;
create policy "contas_dividas: acesso liberado" on public.contas_dividas
  for all to authenticated
  using (public.contas_tem_acesso())
  with check (public.contas_tem_acesso());

create or replace function public.contas_touch() returns trigger
language plpgsql as $$ begin new.atualizado_em = now(); return new; end $$;
drop trigger if exists contas_dividas_touch on public.contas_dividas;
create trigger contas_dividas_touch before update on public.contas_dividas
  for each row execute function public.contas_touch();

-- 3) Atualização em tempo real entre celular e computador
do $$ begin
  alter publication supabase_realtime add table public.contas_dividas;
exception when duplicate_object then null; end $$;

-- 4) Libere os e-mails que podem usar (troque pelo(s) seu(s)):
-- insert into public.contas_acesso (email) values ('seu-email@exemplo.com');
