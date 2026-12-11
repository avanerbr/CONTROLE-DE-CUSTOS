-- ============================================================
-- Migration 0003: separação Pessoa Física x Pessoa Jurídica (estilo DRE)
--
-- O que muda:
--   1. Novos grupos: "michael" e "jamille" (gastos pessoais de cada um).
--      "casa" continua sendo as contas da casa do casal; "empresa" é só a Avaner.
--   2. Categorias ganham "linha do DRE" (impostos, operação, marketing...) e "teto" mensal.
--   3. Despesas ganham "pago com" (conta/cartão da empresa, do Michael ou da Jamille)
--      e "reembolsado" (quando a pessoa pagou algo da empresa do próprio bolso).
--   4. Entradas (faturamento) aceitam também Michael e Jamille.
--   5. Nova tabela "retiradas": pró-labore, distribuição de lucro e reembolsos.
--   6. Nova tabela "finance_settings": valores planejados de pró-labore, alíquota etc.
--
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

-- Função que atualiza a coluna updated_at (recriada caso tenha se perdido na migração do banco)
create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

-- ---------- 1. Grupos ----------
alter table public.categories drop constraint if exists categories_group_type_check;
alter table public.categories add constraint categories_group_type_check
  check (group_type in ('casa', 'empresa', 'investimento', 'michael', 'jamille'));

alter table public.incomes drop constraint if exists incomes_group_type_check;
alter table public.incomes add constraint incomes_group_type_check
  check (group_type in ('casa', 'empresa', 'michael', 'jamille'));

-- ---------- 2. Categorias: linha do DRE e teto ----------
alter table public.categories add column if not exists dre_line text;
alter table public.categories drop constraint if exists categories_dre_line_check;
alter table public.categories add constraint categories_dre_line_check
  check (dre_line is null or dre_line in
    ('impostos', 'operacao', 'marketing', 'ferramentas', 'educacao', 'equipe', 'outros'));

alter table public.categories add column if not exists budget numeric(12, 2);

-- ---------- 3. Despesas: pago com / reembolsado ----------
alter table public.expenses add column if not exists paid_with text;
alter table public.expenses drop constraint if exists expenses_paid_with_check;
alter table public.expenses add constraint expenses_paid_with_check
  check (paid_with is null or paid_with in
    ('conta_pj', 'cartao_pj', 'conta_michael', 'cartao_michael', 'conta_jamille', 'cartao_jamille'));

alter table public.expenses add column if not exists reimbursed boolean not null default false;

-- ---------- Reorganização das categorias atuais ----------
-- Cartões e internets pessoais saem de "Casa" e vão para o pessoal de cada um.
update public.categories set group_type = 'michael'
  where group_type = 'casa' and name in ('Cartão Michael', 'Internet Pessoal - Michael');
update public.categories set group_type = 'jamille'
  where group_type = 'casa' and name in ('Cartão Jamille', 'Internet Pessoal - Jamille');

-- Internet de trabalho da Jamille é custo da empresa.
update public.categories set group_type = 'empresa', dre_line = 'operacao'
  where group_type = 'casa' and name = 'Internet Jamille Trabalho';

-- Linhas do DRE das categorias da empresa que já existiam.
update public.categories set dre_line = 'impostos'
  where group_type = 'empresa' and dre_line is null and name ilike '%imposto%';
update public.categories set dre_line = 'operacao'
  where group_type = 'empresa' and dre_line is null
    and name in ('Aluguel', 'Energia', 'Internet - TIM', 'Água');
update public.categories set dre_line = 'outros'
  where group_type = 'empresa' and dre_line is null;

-- Despesas antigas dos cartões: marca de onde saiu o dinheiro.
update public.expenses e set paid_with = 'cartao_michael'
  from public.categories c
  where c.id = e.category_id and c.name = 'Cartão Michael' and e.paid_with is null;
update public.expenses e set paid_with = 'cartao_jamille'
  from public.categories c
  where c.id = e.category_id and c.name = 'Cartão Jamille' and e.paid_with is null;

-- Categorias novas da empresa, para os gastos que hoje caem no cartão pessoal.
insert into public.categories (name, group_type, color, recurring, dre_line)
select v.name, 'empresa', v.color, v.recurring, v.dre_line
from (values
  ('Simples Nacional (DAS)', '#dc2626', true, 'impostos'),
  ('Contador', '#0891b2', true, 'operacao'),
  ('Anúncios (Meta)', '#db2777', false, 'marketing'),
  ('Sistemas e ferramentas', '#7c3aed', false, 'ferramentas'),
  ('Cursos e eventos (Avaner)', '#ea580c', false, 'educacao')
) as v(name, color, recurring, dre_line)
where not exists (
  select 1 from public.categories c where c.group_type = 'empresa' and c.name = v.name
);

-- ---------- View de despesas (agora com os campos novos no final) ----------
create or replace view public.expenses_view as
select
  e.id,
  e.amount,
  e.expense_date,
  date_trunc('month', e.expense_date)::date as month_ref,
  e.paid,
  e.note,
  e.where_to_pay,
  e.created_by,
  e.created_at,
  c.id as category_id,
  c.name as category_name,
  c.group_type,
  c.color,
  c.recurring,
  e.paid_with,
  e.reimbursed,
  c.dre_line,
  c.budget
from public.expenses e
join public.categories c on c.id = e.category_id;

-- ---------- 5. Retiradas ----------
create table if not exists public.retiradas (
  id uuid primary key default gen_random_uuid(),
  person text not null check (person in ('michael', 'jamille')),
  kind text not null check (kind in ('pro_labore', 'distribuicao', 'reembolso')),
  amount numeric(12, 2) not null check (amount >= 0),
  withdrawal_date date not null default current_date,
  note text,
  created_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists retiradas_date_idx on public.retiradas (withdrawal_date);

drop trigger if exists retiradas_set_updated_at on public.retiradas;
create trigger retiradas_set_updated_at
  before update on public.retiradas
  for each row execute function public.set_updated_at();

create or replace view public.retiradas_view as
select
  r.id,
  r.person,
  r.kind,
  r.amount,
  r.withdrawal_date,
  date_trunc('month', r.withdrawal_date)::date as month_ref,
  r.note,
  r.created_by,
  r.created_at
from public.retiradas r;

alter table public.retiradas enable row level security;

drop policy if exists "retiradas_select" on public.retiradas;
create policy "retiradas_select" on public.retiradas
  for select using (auth.role() = 'authenticated');
drop policy if exists "retiradas_insert" on public.retiradas;
create policy "retiradas_insert" on public.retiradas
  for insert with check (auth.role() = 'authenticated');
drop policy if exists "retiradas_update" on public.retiradas;
create policy "retiradas_update" on public.retiradas
  for update using (auth.role() = 'authenticated');
drop policy if exists "retiradas_delete" on public.retiradas;
create policy "retiradas_delete" on public.retiradas
  for delete using (auth.role() = 'authenticated');

-- ---------- 6. Configurações (uma linha só) ----------
create table if not exists public.finance_settings (
  id int primary key default 1 check (id = 1),
  pro_labore_michael numeric(12, 2) not null default 0,
  pro_labore_jamille numeric(12, 2) not null default 0,
  distribuicao_michael numeric(12, 2) not null default 0,
  distribuicao_jamille numeric(12, 2) not null default 0,
  faturamento_medio numeric(12, 2),           -- se vazio, usa a média do sistema
  aliquota_simples numeric(5, 2) not null default 10,
  reserva_pct numeric(5, 2) not null default 10,
  casa_split_michael_pct numeric(5, 2) not null default 50,
  updated_at timestamptz not null default now()
);

-- Ponto de partida sugerido (ajuste na tela Pró-labore):
-- faturamento de ~R$ 680 mil em 12 meses = ~R$ 56.667/mês; Simples ~10%.
insert into public.finance_settings
  (id, pro_labore_michael, pro_labore_jamille, distribuicao_michael, distribuicao_jamille,
   faturamento_medio, aliquota_simples, reserva_pct, casa_split_michael_pct)
values (1, 9000, 7000, 5000, 3000, 56666.67, 10, 10, 50)
on conflict (id) do nothing;

drop trigger if exists finance_settings_set_updated_at on public.finance_settings;
create trigger finance_settings_set_updated_at
  before update on public.finance_settings
  for each row execute function public.set_updated_at();

alter table public.finance_settings enable row level security;

drop policy if exists "finance_settings_select" on public.finance_settings;
create policy "finance_settings_select" on public.finance_settings
  for select using (auth.role() = 'authenticated');
drop policy if exists "finance_settings_update" on public.finance_settings;
create policy "finance_settings_update" on public.finance_settings
  for update using (auth.role() = 'authenticated');
drop policy if exists "finance_settings_insert" on public.finance_settings;
create policy "finance_settings_insert" on public.finance_settings
  for insert with check (auth.role() = 'authenticated');
