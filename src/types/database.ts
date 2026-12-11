export type GroupType = "empresa" | "casa" | "michael" | "jamille" | "investimento";
export type IncomeGroupType = "empresa" | "casa" | "michael" | "jamille";
export type Person = "michael" | "jamille";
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
  created_by: string | null;
  created_at: string;
}

export interface Expense {
  id: string;
  category_id: string;
  amount: number;
  expense_date: string; // yyyy-mm-dd
  paid: boolean;
  note: string | null;
  where_to_pay: string | null;
  paid_with: PaidWith | null;
  reimbursed: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ExpenseView extends Expense {
  month_ref: string;
  category_name: string;
  group_type: GroupType;
  color: string;
  recurring: boolean;
  dre_line: DreLine | null;
  budget: number | null;
}

export interface Income {
  id: string;
  group_type: IncomeGroupType;
  amount: number;
  income_date: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface IncomeView extends Income {
  month_ref: string;
}

export interface RetiradaView {
  id: string;
  person: Person;
  kind: RetiradaKind;
  amount: number;
  withdrawal_date: string;
  month_ref: string;
  note: string | null;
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
