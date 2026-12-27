import type { SupabaseClient } from "@supabase/supabase-js";
import { formatBRL } from "@/lib/utils";

export type Grupo = "empresa" | "michael" | "jamille";

export interface Payload {
  tipo: "gasto" | "comissao" | "faturamento" | "pro_labore";
  amount: number;
  note: string;
  date: string; // yyyy-mm-dd
  grupo?: Grupo;
  category_id?: string;
  category_name?: string;
  payee?: string | null;
  source?: string;
  person?: "michael" | "jamille";
}

export type ParseResult = Payload | { tipo: "desconhecido" };

function norm(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Data de hoje (ou com deslocamento de dias) no fuso de São Paulo, em yyyy-mm-dd.
function dataSP(offsetDias = 0): string {
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  if (offsetDias === 0) return hoje;
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDias);
  return d.toISOString().slice(0, 10);
}

// Extrai o valor em reais de um texto livre: "150", "1.200,50", "12 mil", "R$ 80".
export function parseValor(text: string): number | null {
  const t = norm(text).replace(/r\$\s*/g, "");
  const m = t.match(/(\d[\d.,]*)\s*(mil|k)?/);
  if (!m) return null;
  let num = m[1];
  const mil = Boolean(m[2]);
  if (num.includes(",")) {
    num = num.replace(/\./g, "").replace(",", ".");
  } else if ((num.match(/\./g) || []).length === 1) {
    const depois = num.split(".")[1];
    if (depois && depois.length === 3) num = num.replace(".", "");
  } else if (num.includes(".")) {
    num = num.replace(/\./g, "");
  }
  let val = parseFloat(num);
  if (isNaN(val)) return null;
  if (mil) val *= 1000;
  return Math.round(val * 100) / 100;
}

function extraiNome(text: string): string | null {
  let t = text.replace(/r\$\s*[\d.,]+\s*(mil|k)?/gi, " ").replace(/[\d.,]+\s*(mil|k)?/gi, " ");
  t = t.replace(/comiss[aã]o|comissao/gi, " ").replace(/\b(empresa|avaner|pj|para|pro|pra)\b/gi, " ");
  t = t.replace(/\s+/g, " ").trim();
  return t || null;
}

export function parseBase(text: string): ParseResult {
  const amount = parseValor(text);
  const n = norm(text);
  if (amount === null || amount <= 0) return { tipo: "desconhecido" };
  const date = /\bontem\b/.test(n) ? dataSP(-1) : dataSP(0);

  if (/\b(faturamento|faturei|faturado|recebi|receita|entrou|vendi|venda)\b/.test(n)) {
    let source = "Outros";
    if (/yamaha/.test(n)) source = "Yamaha";
    else if (/\bhs\b/.test(n)) source = "HS";
    return { tipo: "faturamento", amount, source, note: text.trim(), date };
  }
  if (/pro.?labore/.test(n)) {
    const person: "michael" | "jamille" = /jamille/.test(n) ? "jamille" : "michael";
    return { tipo: "pro_labore", amount, person, note: text.trim(), date };
  }
  if (/comiss/.test(n)) {
    return { tipo: "comissao", amount, payee: extraiNome(text), note: text.trim(), date, grupo: "empresa" };
  }
  let grupo: Grupo = "empresa";
  if (/\b(jamille|esposa)\b/.test(n)) grupo = "jamille";
  else if (/\b(michael|eu|meu|minha|pessoal|casa|mercado)\b/.test(n)) grupo = "michael";
  if (/\b(empresa|avaner|pj|escritorio)\b/.test(n)) grupo = "empresa";
  return { tipo: "gasto", amount, grupo, note: text.trim(), date };
}

type Cat = { id: string; name: string; group_type: string };

export async function resolveCategoria(
  db: SupabaseClient,
  grupo: Grupo,
  text: string
): Promise<{ category_id: string; category_name: string } | null> {
  const { data } = await db.from("categories").select("id,name,group_type").eq("archived", false);
  const cats = (data || []) as Cat[];
  const n = norm(text);
  for (const c of cats) {
    if (c.group_type !== grupo) continue;
    const palavras = norm(c.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
    if (palavras.some((w) => n.includes(w))) {
      return { category_id: c.id, category_name: c.name };
    }
  }
  const padraoNome = grupo === "empresa" ? "despesas diversas / diarias" : grupo === "michael" ? "mercado / gastos diarios" : "";
  const def = cats.find((c) => c.group_type === grupo && norm(c.name) === padraoNome);
  if (def) return { category_id: def.id, category_name: def.name };
  const emp = cats.find((c) => norm(c.name) === "despesas diversas / diarias");
  return emp ? { category_id: emp.id, category_name: `${emp.name} (Avaner)` } : null;
}

export async function catComissoes(db: SupabaseClient): Promise<{ id: string; name: string } | null> {
  const { data } = await db
    .from("categories")
    .select("id,name")
    .eq("group_type", "empresa")
    .eq("name", "Comissões")
    .maybeSingle();
  return (data as { id: string; name: string } | null) ?? null;
}

export async function salvarPayload(db: SupabaseClient, p: Payload): Promise<void> {
  if (p.tipo === "gasto" || p.tipo === "comissao") {
    await db.from("expenses").insert({
      category_id: p.category_id,
      amount: p.amount,
      note: p.note,
      expense_date: p.date,
      payee: p.payee ?? null,
      paid: false,
    });
  } else if (p.tipo === "faturamento") {
    await db.from("incomes").insert({
      group_type: "empresa",
      amount: p.amount,
      income_date: p.date,
      source: p.source ?? "Outros",
      note: p.note,
    });
  } else if (p.tipo === "pro_labore") {
    await db.from("retiradas").insert({
      person: p.person,
      kind: "pro_labore",
      amount: p.amount,
      withdrawal_date: p.date,
      note: p.note,
      paid: false,
    });
  }
}

function labelGrupo(g: string): string {
  return g === "empresa" ? "Avaner" : g === "michael" ? "Michael" : "Jamille";
}

export function resumoPayload(p: Payload): string {
  const v = formatBRL(p.amount);
  const dt = p.date.split("-").reverse().join("/");
  if (p.tipo === "gasto") {
    return `💸 <b>Gasto</b> ${v}\nConta: ${p.category_name}\nQuem paga: ${labelGrupo(p.grupo || "empresa")}\nData: ${dt}`;
  }
  if (p.tipo === "comissao") {
    return `🤝 <b>Comissão</b> ${v}\nPara: ${p.payee || "—"}\nConta: ${p.category_name}\nData: ${dt}`;
  }
  if (p.tipo === "faturamento") {
    return `📈 <b>Faturamento</b> ${v}\nOrigem: ${p.source}\nData: ${dt}`;
  }
  return `🏦 <b>Pró-labore</b> ${v}\nDe: ${labelGrupo(p.person || "michael")}\nData: ${dt}`;
}

export async function relatorioMes(db: SupabaseClient): Promise<string> {
  const ini = `${dataSP(0).slice(0, 7)}-01`;
  const { data: inc } = await db.from("incomes").select("amount").eq("group_type", "empresa").gte("income_date", ini);
  const entradas = (inc || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const { data: exp } = await db.from("expenses_view").select("amount,group_type").eq("group_type", "empresa").gte("expense_date", ini);
  const despEmp = (exp || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const { data: ret } = await db.from("retiradas").select("amount").eq("kind", "pro_labore").gte("withdrawal_date", ini);
  const prolabore = (ret || []).reduce((s: number, r: { amount: number }) => s + Number(r.amount), 0);
  const resultado = entradas - despEmp;
  const mesLabel = new Date(`${ini}T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return `📊 <b>${mesLabel.charAt(0).toUpperCase() + mesLabel.slice(1)}</b>\n\n📈 Faturamento: ${formatBRL(entradas)}\n💸 Despesas Avaner: ${formatBRL(despEmp)}\n🏦 Pró-labore: ${formatBRL(prolabore)}\n\n<b>Resultado: ${formatBRL(resultado)}</b>`;
}
