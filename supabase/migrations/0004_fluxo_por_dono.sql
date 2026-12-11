-- ============================================================
-- Migration 0004: cada conta tem um DONO (Avaner, Michael ou Jamille)
--
-- O que muda:
--   1. Categorias ganham "kind" (tipo): empresa, casa, pessoal, cartao, investimento.
--      Serve só para relatório — quem paga passa a ser o "group_type" (empresa/michael/jamille).
--   2. Contas da casa e investimentos passam a ser do Michael,
--      exceto o plano de saúde, que passa a ser da Jamille.
--   3. Retiradas (pró-labore etc.) ganham "pago".
--   4. Entradas ganham "origem" (Yamaha, HS, Outros).
--
-- Pode rodar mais de uma vez sem problema.
-- ============================================================

-- ---------- 1. Tipo da conta ----------
alter table public.categories add column if not exists kind text;
alter table public.categories drop constraint if exists categories_kind_check;
alter table public.categories add constraint categories_kind_check
  check (kind is null or kind in ('empresa', 'casa', 'pessoal', 'cartao', 'investimento'));

update public.categories set kind = 'empresa' where kind is null and group_type = 'empresa';
update public.categories set kind = 'casa' where kind is null and group_type = 'casa';
update public.categories set kind = 'investimento' where kind is null and group_type = 'investimento';
update public.categories set kind = 'cartao'
  where kind is null and group_type in ('michael', 'jamille') and name ilike 'cart%';
update public.categories set kind = 'pessoal'
  where kind is null and group_type in ('michael', 'jamille');

-- ---------- 2. Quem paga ----------
update public.categories set group_type = 'jamille'
  where group_type = 'casa' and name ilike 'plano de sa%';
update public.categories set group_type = 'michael'
  where group_type in ('casa', 'investimento');

-- ---------- 3. Retirada paga ----------
alter table public.retiradas add column if not exists paid boolean;
update public.retiradas set paid = true where paid is null;
alter table public.retiradas alter column paid set default false;
alter table public.retiradas alter column paid set not null;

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
  r.created_at,
  r.paid
from public.retiradas r;

-- ---------- 4. Origem do faturamento ----------
alter table public.incomes add column if not exists source text;

create or replace view public.incomes_view as
select
  i.id,
  i.amount,
  i.income_date,
  date_trunc('month', i.income_date)::date as month_ref,
  i.note,
  i.group_type,
  i.created_by,
  i.created_at,
  i.source
from public.incomes i;

-- ---------- View de despesas com o tipo ----------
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
  c.budget,
  c.kind,
  c.archived
from public.expenses e
join public.categories c on c.id = e.category_id;

-- Reserva começa zerada (o Michael decidiu deixar tudo como lucro).
update public.finance_settings set reserva_pct = 0 where id = 1 and reserva_pct = 10;
