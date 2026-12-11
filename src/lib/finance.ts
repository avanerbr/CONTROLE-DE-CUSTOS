import type {
  DreLine,
  ExpenseView,
  FinanceSettings,
  GroupType,
  IncomeGroupType,
  IncomeView,
  PaidWith,
  Person,
  RetiradaKind,
  RetiradaView,
} from "@/types/database";

// ---------- Rótulos ----------

export const GROUPS: { key: GroupType; label: string; short: string; color: string; pj: boolean }[] = [
  { key: "empresa", label: "Avaner (empresa)", short: "Avaner", color: "#16a34a", pj: true },
  { key: "casa", label: "Casa (do casal)", short: "Casa", color: "#2563eb", pj: false },
  { key: "michael", label: "Pessoal Michael", short: "Michael", color: "#0ea5e9", pj: false },
  { key: "jamille", label: "Pessoal Jamille", short: "Jamille", color: "#ec4899", pj: false },
  { key: "investimento", label: "Investimentos", short: "Investimento", color: "#a855f7", pj: false },
];

export function groupLabel(g: GroupType): string {
  return GROUPS.find((x) => x.key === g)?.label ?? g;
}

export const INCOME_GROUPS: { key: IncomeGroupType; label: string }[] = [
  { key: "empresa", label: "Faturamento Avaner" },
  { key: "michael", label: "Outras rendas Michael" },
  { key: "jamille", label: "Outras rendas Jamille" },
  { key: "casa", label: "Outras rendas da casa" },
];

export const DRE_LINES: { key: DreLine; label: string }[] = [
  { key: "impostos", label: "Impostos" },
  { key: "operacao", label: "Operação (sede, contas, contador)" },
  { key: "marketing", label: "Marketing e anúncios" },
  { key: "ferramentas", label: "Sistemas e ferramentas" },
  { key: "educacao", label: "Cursos e eventos" },
  { key: "equipe", label: "Equipe e comissões" },
  { key: "outros", label: "Outros / sem classificação" },
];

export function dreLabel(l: DreLine | null): string {
  return DRE_LINES.find((x) => x.key === (l ?? "outros"))?.label ?? "Outros";
}

export const PAID_WITH: { key: PaidWith; label: string; owner: "pj" | Person }[] = [
  { key: "conta_pj", label: "Conta da Avaner", owner: "pj" },
  { key: "cartao_pj", label: "Cartão da Avaner", owner: "pj" },
  { key: "conta_michael", label: "Conta do Michael", owner: "michael" },
  { key: "cartao_michael", label: "Cartão do Michael", owner: "michael" },
  { key: "conta_jamille", label: "Conta da Jamille", owner: "jamille" },
  { key: "cartao_jamille", label: "Cartão da Jamille", owner: "jamille" },
];

export function paidWithLabel(p: PaidWith | null): string {
  return PAID_WITH.find((x) => x.key === p)?.label ?? "Não informado";
}

export function paidWithOwner(p: PaidWith | null): "pj" | Person | null {
  return PAID_WITH.find((x) => x.key === p)?.owner ?? null;
}

export const RETIRADA_KINDS: { key: RetiradaKind; label: string }[] = [
  { key: "pro_labore", label: "Pró-labore" },
  { key: "distribuicao", label: "Distribuição de lucro" },
  { key: "reembolso", label: "Reembolso (pagou algo da empresa)" },
];

export const PEOPLE: { key: Person; label: string }[] = [
  { key: "michael", label: "Michael" },
  { key: "jamille", label: "Jamille" },
];

// ---------- Mistura PF x PJ ----------

/** Despesa da empresa paga com dinheiro pessoal: a empresa deve devolver. */
export function isCompanyPaidByPerson(e: ExpenseView): boolean {
  const owner = paidWithOwner(e.paid_with);
  return e.group_type === "empresa" && (owner === "michael" || owner === "jamille");
}

/** Conta pessoal paga com dinheiro da empresa: mistura (vira retirada). */
export function isPersonalPaidByCompany(e: ExpenseView): boolean {
  return e.group_type !== "empresa" && paidWithOwner(e.paid_with) === "pj";
}

// ---------- DRE ----------

export interface CompanyDre {
  faturamento: number;
  impostos: number;
  impostosEstimado: boolean;
  custos: { key: DreLine; label: string; value: number }[];
  custosTotal: number;
  resultadoOperacional: number;
  proLabore: { michael: number; jamille: number };
  reserva: number;
  lucroDisponivel: number;
  distribuicao: { michael: number; jamille: number };
  reembolsosPagos: number;
  fica: number;
  margem: number;
  devendoReembolso: number;
  pessoalPagoPelaEmpresa: number;
}

export interface PersonDre {
  person: Person;
  proLabore: number;
  distribuicao: number;
  reembolsos: number;
  outrasRendas: number;
  entradas: number;
  parteCasa: number;
  pessoal: number;
  investimentos: number;
  saidas: number;
  sobra: number;
  pagoPelaEmpresa: number;
}

export interface DreInput {
  expenses: ExpenseView[];
  incomes: IncomeView[];
  retiradas: RetiradaView[];
  settings: FinanceSettings;
  /** quantos meses os dados cobrem (para mostrar média); 1 = mês único */
  months: number;
  /** usar valores planejados de pró-labore/distribuição em vez dos lançados */
  usePlanned?: boolean;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);

export function computeDre(input: DreInput): { company: CompanyDre; people: PersonDre[] } {
  const { expenses, incomes, retiradas, settings, months } = input;
  const n = Math.max(1, months);
  const div = (v: number) => v / n;

  const faturamento = div(sum(incomes.filter((i) => i.group_type === "empresa").map((i) => Number(i.amount))));

  const empresa = expenses.filter((e) => e.group_type === "empresa");
  let impostos = div(sum(empresa.filter((e) => e.dre_line === "impostos").map((e) => Number(e.amount))));
  let impostosEstimado = false;
  if (impostos === 0 && faturamento > 0) {
    impostos = (faturamento * Number(settings.aliquota_simples)) / 100;
    impostosEstimado = true;
  }

  const custos = DRE_LINES.filter((l) => l.key !== "impostos").map((l) => ({
    key: l.key,
    label: l.label,
    value: div(
      sum(
        empresa
          .filter((e) => (e.dre_line ?? "outros") === l.key)
          .map((e) => Number(e.amount))
      )
    ),
  }));
  const custosTotal = sum(custos.map((c) => c.value));
  const resultadoOperacional = faturamento - impostos - custosTotal;

  const ret = (person: Person, kind: RetiradaKind) =>
    div(sum(retiradas.filter((r) => r.person === person && r.kind === kind).map((r) => Number(r.amount))));

  const proLabore = input.usePlanned
    ? { michael: Number(settings.pro_labore_michael), jamille: Number(settings.pro_labore_jamille) }
    : { michael: ret("michael", "pro_labore"), jamille: ret("jamille", "pro_labore") };
  const distribuicao = input.usePlanned
    ? { michael: Number(settings.distribuicao_michael), jamille: Number(settings.distribuicao_jamille) }
    : { michael: ret("michael", "distribuicao"), jamille: ret("jamille", "distribuicao") };

  const aposProLabore = resultadoOperacional - proLabore.michael - proLabore.jamille;
  const reserva = aposProLabore > 0 ? (aposProLabore * Number(settings.reserva_pct)) / 100 : 0;
  const lucroDisponivel = aposProLabore - reserva;
  const reembolsosPagos = input.usePlanned ? 0 : ret("michael", "reembolso") + ret("jamille", "reembolso");
  const fica = lucroDisponivel - distribuicao.michael - distribuicao.jamille;

  const devendoReembolso = div(
    sum(expenses.filter((e) => isCompanyPaidByPerson(e) && !e.reimbursed).map((e) => Number(e.amount)))
  );
  const pessoalPagoPelaEmpresa = div(
    sum(expenses.filter(isPersonalPaidByCompany).map((e) => Number(e.amount)))
  );

  const company: CompanyDre = {
    faturamento,
    impostos,
    impostosEstimado,
    custos,
    custosTotal,
    resultadoOperacional,
    proLabore,
    reserva,
    lucroDisponivel,
    distribuicao,
    reembolsosPagos,
    fica,
    margem: faturamento > 0 ? resultadoOperacional / faturamento : 0,
    devendoReembolso,
    pessoalPagoPelaEmpresa,
  };

  const splitM = Number(settings.casa_split_michael_pct) / 100;
  const casaTotal = div(sum(expenses.filter((e) => e.group_type === "casa").map((e) => Number(e.amount))));
  const invTotal = div(sum(expenses.filter((e) => e.group_type === "investimento").map((e) => Number(e.amount))));
  const casaRendas = div(sum(incomes.filter((i) => i.group_type === "casa").map((i) => Number(i.amount))));

  const people: PersonDre[] = (["michael", "jamille"] as Person[]).map((p) => {
    const share = p === "michael" ? splitM : 1 - splitM;
    const reembolsos = input.usePlanned ? 0 : ret(p, "reembolso");
    const outrasRendas =
      div(sum(incomes.filter((i) => i.group_type === p).map((i) => Number(i.amount)))) + casaRendas * share;
    const entradas = proLabore[p] + distribuicao[p] + reembolsos + outrasRendas;
    const parteCasa = casaTotal * share;
    const pessoal = div(sum(expenses.filter((e) => e.group_type === p).map((e) => Number(e.amount))));
    const investimentos = invTotal * share;
    const saidas = parteCasa + pessoal + investimentos;
    const pagoPelaEmpresa = div(
      sum(
        expenses
          .filter(isPersonalPaidByCompany)
          .map((e) => {
            if (e.group_type === p) return Number(e.amount);
            if (e.group_type === "casa" || e.group_type === "investimento") return Number(e.amount) * share;
            return 0;
          })
      )
    );
    return {
      person: p,
      proLabore: proLabore[p],
      distribuicao: distribuicao[p],
      reembolsos,
      outrasRendas,
      entradas,
      parteCasa,
      pessoal,
      investimentos,
      saidas,
      sobra: entradas - saidas,
      pagoPelaEmpresa,
    };
  });

  return { company, people };
}

/** Fator R do Simples: folha (inclui pró-labore) dos últimos 12 meses / faturamento dos últimos 12 meses. */
export function fatorR(proLaboreMensalTotal: number, faturamentoMensal: number): number {
  if (faturamentoMensal <= 0) return 0;
  return proLaboreMensalTotal / faturamentoMensal;
}

export function pct(v: number): string {
  return `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}
