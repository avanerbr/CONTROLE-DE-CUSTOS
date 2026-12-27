-- Avaner Viagens (27/12/2026): tabelas do bot de viagens/pontos.
-- Banco compartilhado (aplicações). NÃO altera tabelas existentes.
create table if not exists public.viagens_config (
  id int primary key default 1 check (id = 1),
  ativo boolean not null default true,
  destino text not null default 'Orlando (MCO)',
  data_ida date not null default '2027-12-20',
  data_volta date not null default '2028-01-05',
  flex_dias int not null default 4,
  passageiros int not null default 2,
  malas_23kg int not null default 2,
  tetos jsonb not null default '{}'::jsonb,
  pontos jsonb not null default '{}'::jsonb,
  observacoes text,
  atualizado_em timestamptz not null default now()
);
create table if not exists public.viagens_avisos (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  rotina text not null check (rotina in ('diaria','semanal','teste')),
  sinal text not null default 'info' check (sinal in ('verde','amarelo','vermelho','info')),
  titulo text not null,
  mensagem text not null,
  link text,
  dados jsonb not null default '{}'::jsonb,
  status text not null default 'pendente' check (status in ('pendente','enviando','enviado','erro')),
  tentativas int not null default 0,
  enviado_em timestamptz,
  erro text
);
create index if not exists viagens_avisos_pendentes_idx on public.viagens_avisos (criado_em) where status in ('pendente','erro');
alter table public.viagens_config enable row level security;
alter table public.viagens_avisos enable row level security;
