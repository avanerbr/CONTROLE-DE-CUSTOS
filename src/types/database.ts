// Quem paga a conta. "casa" e "investimento" são grupos antigos (mantidos só por compatibilidade).
export type GroupType = "empresa" | "michael" | "jamille" | "casa" | "investimento";
export type Owner = "empresa" | "michael" | "jamille";
export type IncomeGroupType = "empresa" | "michael" | "jamille" | "casa";
export type Person = "michael" | "jamille";
export type Kind = "empresa" | "casa" | "pessoal" | "cartao" | "investimento";
export type DreLine =
  | "impostos"
  | "operacao"
  | "marketing"
  | "ferramentas"
  | "educacao"
  | "equipe"
  | "outros";
export type PaidWith =
  | "conta_pj"
  | "cartao_pj"
  | "conta_michael"
  | "cartao_michael"
  | "conta_jamille"
  | "cartao_jamille";
export type RetiradaKind = "pro_labore" | "distribuicao" | "reembolso";

export interface Category {
  id: string;
  name: string;
  group_type: GroupType;
  color: string;
  recurring: boolean;
  archived: boolean;
  dre_line: DreLine | null;
  budget: number | null;
  kind: Kind | null;
  created_by: string | null;
  created_at: string;
}

export interface ExpenseView {
  id: string;
  category_id: string;
  amount: number;
  expense_date: string; // yyyy-mm-dd
  month_ref: string;
  paid: boolean;
  note: string | null;
  where_to_pay: string | null;
  paid_with: PaidWith | null;
  reimbursed: boolean;
  category_name: string;
  group_type: GroupType;
  color: string;
  recurring: boolean;
  dre_line: DreLine | null;
  budget: number | null;
  kind: Kind | null;
  archived: boolean;
  payee: string | null;
}

export interface IncomeView {
  id: string;
  group_type: IncomeGroupType;
  amount: number;
  income_date: string;
  month_ref: string;
  note: string | null;
  source: string | null;
}

export interface RetiradaView {
  id: string;
  person: Person;
  kind: RetiradaKind;
  amount: number;
  withdrawal_date: string;
  month_ref: string;
  note: string | null;
  paid: boolean;
}

export interface FinanceSettings {
  id: number;
  pro_labore_michael: number;
  pro_labore_jamille: number;
  distribuicao_michael: number;
  distribuicao_jamille: number;
  faturamento_medio: number | null;
  aliquota_simples: number;
  reserva_pct: number;
  casa_split_michael_pct: number;
}
