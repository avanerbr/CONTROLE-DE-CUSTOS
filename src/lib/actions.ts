"use client";

import { createClient } from "@/lib/supabase/client";
import { currentMonthRef } from "@/lib/utils";
import type { Category, DreLine, Kind, Owner, PaidWith } from "@/types/database";

const COLORS = ["#2563eb", "#16a34a", "#f97316", "#8b5cf6", "#ec4899", "#0ea5e9", "#dc2626", "#64748b"];

function dateForMonth(monthRef: string): string {
  if (monthRef === currentMonthRef()) return new Date().toISOString().slice(0, 10);
  return monthRef;
}

export async function updateExpense(
  id: string,
  patch: Partial<{ amount: number; paid: boolean; note: string | null; paid_with: PaidWith | null; reimbursed: boolean }>
) {
  const { error } = await createClient().from("expenses").update(patch).eq("id", id);
  return !error;
}

export async function deleteExpense(id: string) {
  const { error } = await createClient().from("expenses").delete().eq("id", id);
  return !error;
}

export async function updateCategory(
  id: string,
  patch: Partial<{
    name: string;
    group_type: Owner;
    recurring: boolean;
    budget: number | null;
    dre_line: DreLine | null;
    kind: Kind | null;
    archived: boolean;
  }>
) {
  const { error } = await createClient().from("categories").update(patch).eq("id", id);
  return !error;
}

/** Muda quem paga a conta (vale para todos os meses dessa conta). */
export async function moveCategory(cat: { id: string; kind: Kind | null; dre_line: DreLine | null }, to: Owner) {
  if (to === "empresa") {
    return updateCategory(cat.id, { group_type: "empresa", kind: "empresa", dre_line: cat.dre_line ?? "outros" });
  }
  return updateCategory(cat.id, {
    group_type: to,
    kind: cat.kind && cat.kind !== "empresa" ? cat.kind : "pessoal",
    dre_line: null,
  });
}

/** Lança uma conta no mês. Se já existir uma conta com esse nome para esse dono, usa ela; senão cria. */
export async function addBill(opts: {
  owner: Owner;
  name: string;
  amount: number;
  month: string;
  categories: Category[];
  dreLine?: DreLine;
  recurring?: boolean;
}): Promise<string | null> {
  const supabase = createClient();
  const name = opts.name.trim();
  if (!name) return "Digite o nome da conta.";

  let cat = opts.categories.find(
    (c) => c.group_type === opts.owner && c.name.trim().toLowerCase() === name.toLowerCase()
  );
  if (!cat) {
    const { data, error } = await supabase
      .from("categories")
      .insert({
        name,
        group_type: opts.owner,
        recurring: opts.recurring ?? false,
        color: COLORS[opts.categories.length % COLORS.length],
        kind: opts.owner === "empresa" ? "empresa" : "pessoal",
        dre_line: opts.owner === "empresa" ? opts.dreLine ?? "outros" : null,
      })
      .select()
      .single();
    if (error || !data) return "Não foi possível criar a conta.";
    cat = data as Category;
  }

  const { error } = await supabase.from("expenses").insert({
    category_id: cat.id,
    amount: opts.amount,
    expense_date: dateForMonth(opts.month),
    paid: false,
    paid_with:
      opts.owner === "empresa" ? "conta_pj" : opts.owner === "michael" ? "conta_michael" : "conta_jamille",
  });
  return error ? "Não foi possível lançar a conta." : null;
}

export async function upsertRetirada(opts: {
  id?: string;
  person: "michael" | "jamille";
  kind: "pro_labore" | "distribuicao" | "reembolso";
  amount: number;
  month: string;
  paid?: boolean;
}) {
  const supabase = createClient();
  if (opts.id) {
    const patch: { amount: number; paid?: boolean } = { amount: opts.amount };
    if (opts.paid !== undefined) patch.paid = opts.paid;
    const { error } = await supabase.from("retiradas").update(patch).eq("id", opts.id);
    return !error;
  }
  const { error } = await supabase.from("retiradas").insert({
    person: opts.person,
    kind: opts.kind,
    amount: opts.amount,
    withdrawal_date: opts.month,
    paid: opts.paid ?? false,
  });
  return !error;
}
