import type {
  DreLine,
  ExpenseView,
  FinanceSettings,
  IncomeView,
  Kind,
  Owner,
  PaidWith,
  Person,
  RetiradaKind,
  RetiradaView,
} from "@/types/database";

// ---------- Rótulos ----------

export const OWNERS: { key: Owner; label: string; color: string }[] = [
  { key: "empresa", label: "Avaner", color: "#16a34a" },
  { key: "michael", label: "Michael", color: "#2563eb" },
  { key: "jamille", label: "Jamille", color: "#db2777" },
];

export function ownerLabel(o: string): string {
  return OWNERS.find((x) => x.key === o)?.label ?? o;
}

/** Grupos antigos (casa/investimento) contam como Michael. */
export function ownerOf(groupType: string): Owner {
  if (groupType === "empresa" || groupType === "jamille") return groupType;
  return "michael";
}

export const KINDS: { key: Kind; label: string }[] = [
  { key: "casa", label: "Casa" },
  { key: "pessoal", label: "Pessoal" },
  { key: "cartao", label: "Cartão de crédito" },
  { key: "investimento", label: "Investimento" },
  { key: "empresa", label: "Empresa" },
];

export const DRE_LINES: { key: DreLine; label: string }[] = [
  { key: "impostos", label: "Impostos" },
  { key: "operacao", label: "Operação (sede, contas, contador)" },
  { key: "marketing", label: "Marketing e anúncios" },
  { key: "ferramentas", label: "Sistemas e ferramentas" },
  { key: "educacao", label: "Cursos e eventos" },
  { key: "equipe", label: "Equipe e comissões" },
  { key: "outros", label: "Outros" },
];

export const PAID_WITH: { key: PaidWith; label: string; owner: Owner }[] = [
  { key: "conta_pj", label: "Conta da Avaner", owner: "empresa" },
  { key: "cartao_pj", label: "Cartão da Avaner", owner: "empresa" },
  { key: "conta_michael", label: "Conta do Michael", owner: "michael" },
  { key: "cartao_michael", label: "Cartão do Michael", owner: "michael" },
  { key: "conta_jamille", label: "Conta da Jamille", owner: "jamille" },
  { key: "cartao_jamille", label: "Cartão da Jamille", owner: "jamille" },
];

export const RETIRADA_KINDS: { key: RetiradaKind; label: string }[] = [
  { key: "pro_labore", label: "Pró-labore" },
  { key: "distribuicao", label: "Distribuição de lucro" },
  { key: "reembolso", label: "Reembolso" },
];

export const PEOPLE: { key: Person; label: string }[] = [
  { key: "michael", label: "Michael" },
  { key: "jamille", label: "Jamille" },
];

export const INCOME_SOURCES = ["Yamaha", "HS Consórcios", "Outros"];

// ---------- Números ----------

/** Lê valores digitados no jeito brasileiro ("12.000,50") ou com ponto decimal ("12000.50"). */
export function parseMoney(input: string | number | null | undefined): number {
  if (typeof input === "number") return isNaN(input) ? 0 : input;
  if (!input) return 0;
  let s = String(input).replace(/R\$|\s/g, "");
  if (s.includes(",")) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else if ((s.match(/\./g) ?? []).length > 1) {
    s = s.replace(/\./g, "");
  } else if (/^\d{1,3}\.\d{3}$/.test(s)) {
    // "12.000" = doze mil
    s = s.replace(".", "");
  }
  const n = Number(s);
  return isNaN(n) ? 0 : n;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const amt = (x: { amount: number }) => Number(x.amount);

// ---------- Mistura PF x PJ ----------

/** De quem saiu o dinheiro não bate com o dono da conta. */
export function mixLabel(e: ExpenseView): string | null {
  const payer = PAID_WITH.find((p) => p.key === e.paid_with)?.owner;
  const owner = ownerOf(e.group_type);
  if (!payer || payer === owner) return null;
  if (owner === "empresa") return e.reimbursed ? "Reembolsado" : `Avaner deve a ${ownerLabel(payer)}`;
  if (payer === "empresa") return "Pago pela Avaner";
  return `Pago por ${ownerLabel(payer)}`;
}

// ---------- Resultado do mês ----------

export interface MonthResult {
  faturamento: number;
  impostosLancados: number;
  impostosEstimados: number;
  impostos: number;
  custosAvaner: number;
  resultadoOperacao: number;
  proLabore: Record<Person, number>;
  distribuicao: Record<Person, number>;
  reembolso: Record<Person, number>;
  reserva: number;
  ficaNaAvaner: number;
  pessoa: Record<Person, { entra: number; sai: number; sobra: number; outrasRendas: number }>;
}

export function computeMonth(
  expenses: ExpenseView[],
  incomes: IncomeView[],
  retiradas: RetiradaView[],
  settings: FinanceSettings
): MonthResult {
  const faturamento = sum(incomes.filter((i) => i.group_type === "empresa").map(amt));
  const avaner = expenses.filter((e) => ownerOf(e.group_type) === "empresa");
  const impostosLancados = sum(avaner.filter((e) => e.dre_line === "impostos").map(amt));
  const impostosEstimados = (faturamento * Number(settings.aliquota_simples)) / 100;
  const impostos = impostosLancados > 0 ? impostosLancados : impostosEstimados;
  const custosAvaner = sum(avaner.filter((e) => e.dre_line !== "impostos").map(amt));
  const resultadoOperacao = faturamento - impostos - custosAvaner;

  const ret = (p: Person, k: RetiradaKind) =>
    sum(retiradas.filter((r) => r.person === p && r.kind === k).map(amt));
  const proLabore = { michael: ret("michael", "pro_labore"), jamille: ret("jamille", "pro_labore") };
  const distribuicao = { michael: ret("michael", "distribuicao"), jamille: ret("jamille", "distribuicao") };
  const reembolso = { michael: ret("michael", "reembolso"), jamille: ret("jamille", "reembolso") };

  const aposProLabore = resultadoOperacao - proLabore.michael - proLabore.jamille;
  const reserva = aposProLabore > 0 ? (aposProLabore * Number(settings.reserva_pct)) / 100 : 0;
  const ficaNaAvaner =
    aposProLabore - reserva - distribuicao.michael - distribuicao.jamille - reembolso.michael - reembolso.jamille;

  const pessoa = {} as MonthResult["pessoa"];
  for (const p of ["michael", "jamille"] as Person[]) {
    const outrasRendas = sum(incomes.filter((i) => i.group_type === p).map(amt));
    const entra = proLabore[p] + distribuicao[p] + reembolso[p] + outrasRendas;
    const sai = sum(expenses.filter((e) => ownerOf(e.group_type) === p).map(amt));
    pessoa[p] = { entra, sai, sobra: entra - sai, outrasRendas };
  }

  return {
    faturamento,
    impostosLancados,
    impostosEstimados,
    impostos,
    custosAvaner,
    resultadoOperacao,
    proLabore,
    distribuicao,
    reembolso,
    reserva,
    ficaNaAvaner,
    pessoa,
  };
}

/** Fator R do Simples: pró-labore (folha) ÷ faturamento. */
export function fatorR(proLaboreMensalTotal: number, faturamentoMensal: number): number {
  if (faturamentoMensal <= 0) return 0;
  return proLaboreMensalTotal / faturamentoMensal;
}

export function pct(v: number): string {
  return `${(v * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%`;
}

// ---------- Comissões ----------

export const COMMISSION_NAME = "Comissões";

/** Lançamento da conta única de comissões da Avaner. */
export function isCommission(e: { category_name: string; group_type: string }): boolean {
  return e.group_type === "empresa" && e.category_name === COMMISSION_NAME;
}
