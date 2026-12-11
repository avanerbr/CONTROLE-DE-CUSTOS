"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Category, ExpenseView, GroupType, PaidWith } from "@/types/database";
import { currentMonthRef, formatBRL } from "@/lib/utils";
import MonthPicker from "@/components/MonthPicker";
import {
  GROUPS,
  PAID_WITH,
  isCompanyPaidByPerson,
  isPersonalPaidByCompany,
} from "@/lib/finance";

/** Sugestão de "pago com" conforme o grupo da categoria. */
function defaultPaidWith(group: GroupType | undefined): PaidWith | "" {
  if (group === "empresa") return "conta_pj";
  if (group === "michael") return "cartao_michael";
  if (group === "jamille") return "cartao_jamille";
  return "";
}

const EMPTY_GROUPS = () =>
  ({ empresa: [], casa: [], michael: [], jamille: [], investimento: [] }) as Record<GroupType, never[]>;

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export default function DespesasPage() {
  const supabase = createClient();
  const [month, setMonth] = useState(currentMonthRef());
  const [categories, setCategories] = useState<Category[]>([]);
  const [expenses, setExpenses] = useState<ExpenseView[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const recurringSyncRef = useRef(false);

  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayStr());
  const [paid, setPaid] = useState(false);
  const [paidWith, setPaidWith] = useState<PaidWith | "">("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadCategories() {
    const { data, error: queryError } = await supabase
      .from("categories")
      .select("*")
      .eq("archived", false)
      .order("group_type")
      .order("name");

    // Nunca interprete uma falha de leitura como ausência de categorias.
    if (queryError || !data) throw new Error("Não foi possível consultar as categorias.");
    setCategories(data as Category[]);
    if (!categoryId && data.length > 0) {
      setCategoryId((data as Category[])[0].id);
      setPaidWith(defaultPaidWith((data as Category[])[0].group_type));
    }
    return data as Category[];
  }

  async function loadExpenses() {
    const { data, error: queryError } = await supabase
      .from("expenses_view")
      .select("*")
      .eq("month_ref", month)
      .order("expense_date", { ascending: false });

    if (queryError || !data) throw new Error("Não foi possível consultar as despesas.");
    setExpenses(data as ExpenseView[]);
    return data as ExpenseView[];
  }

  // Gera as contas recorrentes somente após confirmar que as consultas funcionaram.
  // Falha de leitura jamais deve ser interpretada como mês vazio.
  async function ensureRecurringExpenses(cats: Category[], monthRef: string) {
    if (recurringSyncRef.current) return;
    const recurringCats = cats.filter((c) => c.recurring && !c.archived);
    if (recurringCats.length === 0) return;

    recurringSyncRef.current = true;
    setSyncing(true);
    try {
      const { data: existing, error: existingError } = await supabase
        .from("expenses_view")
        .select("category_id")
        .eq("month_ref", monthRef);
      if (existingError || !existing) {
        throw new Error("Não foi possível verificar as contas existentes. Nenhuma despesa automática foi criada.");
      }

      const existingIds = new Set(existing.map((e: { category_id: string }) => e.category_id));
      const missing = recurringCats.filter((c) => !existingIds.has(c.id));
      if (missing.length === 0) return;

      const toInsert: {
        category_id: string;
        amount: number;
        expense_date: string;
        paid: boolean;
        paid_with: PaidWith | null;
      }[] = [];
      for (const cat of missing) {
        const { data: previous, error: previousError } = await supabase
          .from("expenses")
          .select("amount, paid_with")
          .eq("category_id", cat.id)
          .lt("expense_date", monthRef)
          .order("expense_date", { ascending: false })
          .limit(1);
        if (previousError || !previous) {
          throw new Error("Falha ao consultar valores anteriores. Nenhuma despesa automática foi criada.");
        }

        const previousAmount = previous.length > 0 ? Number(previous[0].amount) : 0;
        const previousPaidWith =
          previous.length > 0 ? ((previous[0] as { paid_with: PaidWith | null }).paid_with ?? null) : null;
        toInsert.push({ category_id: cat.id, amount: previousAmount, expense_date: monthRef, paid: false, paid_with: previousPaidWith });
      }

      // Releitura imediatamente antes da gravação, para evitar duplicações
      // caso outro carregamento tenha preenchido o mês durante a preparação.
      const { data: latest, error: latestError } = await supabase
        .from("expenses_view")
        .select("category_id")
        .eq("month_ref", monthRef);
      if (latestError || !latest) {
        throw new Error("Falha na conferência final. Nenhuma despesa automática foi criada.");
      }
      const latestIds = new Set(latest.map((e: { category_id: string }) => e.category_id));
      const trulyMissing = toInsert.filter((e) => !latestIds.has(e.category_id));
      if (trulyMissing.length > 0) {
        const { error: insertError } = await supabase.from("expenses").insert(trulyMissing);
        if (insertError) throw new Error("Não foi possível gerar as despesas recorrentes.");
      }
    } finally {
      recurringSyncRef.current = false;
      setSyncing(false);
    }
  }

  async function refreshAll() {
    setLoading(true);
    setError(null);
    try {
      const cats = await loadCategories();
      await ensureRecurringExpenses(cats, month);
      await loadExpenses();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao carregar despesas.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refreshAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(amount.replace(",", "."));
    if (!categoryId || !value || value <= 0) {
      setError("Escolha uma categoria e um valor válido.");
      return;
    }
    setSaving(true);
    setError(null);

    const { error } = await supabase.from("expenses").insert({
      category_id: categoryId,
      amount: value,
      expense_date: date,
      paid,
      note: note || null,
      paid_with: paidWith || null,
    });

    setSaving(false);

    if (error) {
      setError("Não foi possível salvar a despesa.");
      return;
    }

    setAmount("");
    setNote("");
    setPaid(false);
    loadExpenses();
  }

  async function togglePaid(exp: ExpenseView) {
    await supabase.from("expenses").update({ paid: !exp.paid }).eq("id", exp.id);
    loadExpenses();
  }

  async function updateAmount(id: string, value: number) {
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, amount: value } : e)));
    await supabase.from("expenses").update({ amount: value }).eq("id", id);
  }

  async function updateExpense(id: string, patch: { paid_with?: PaidWith | null; reimbursed?: boolean }) {
    setExpenses((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
    await supabase.from("expenses").update(patch).eq("id", id);
  }

  async function handleDelete(id: string) {
    if (!confirm("Excluir esta despesa?")) return;
    await supabase.from("expenses").delete().eq("id", id);
    loadExpenses();
  }

  const categoriesByGroup = useMemo(() => {
    const map = EMPTY_GROUPS() as Record<GroupType, Category[]>;
    for (const c of categories) map[c.group_type].push(c);
    return map;
  }, [categories]);

  const grouped = useMemo(() => {
    const groups = EMPTY_GROUPS() as Record<GroupType, ExpenseView[]>;
    for (const e of expenses) groups[e.group_type].push(e);
    return groups;
  }, [expenses]);

  const paidSummary = useMemo(() => {
    const paidTotal = expenses.filter((e) => e.paid).reduce((s, e) => s + Number(e.amount), 0);
    const pendingTotal = expenses.filter((e) => !e.paid).reduce((s, e) => s + Number(e.amount), 0);
    const paidCount = expenses.filter((e) => e.paid).length;
    const pendingCount = expenses.filter((e) => !e.paid).length;
    return { paidTotal, pendingTotal, paidCount, pendingCount };
  }, [expenses]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Lançar despesas</h1>
          <p className="text-sm text-slate-500">
            Contas fixas entram sozinhas todo mês (é só ajustar o valor) — gastos avulsos você
            lança na hora.
          </p>
        </div>
        <MonthPicker value={month} onChange={setMonth} />
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="card flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Pago</p>
            <p className="text-lg font-semibold text-green-700">{formatBRL(paidSummary.paidTotal)}</p>
          </div>
          <span className="text-xs text-slate-400">{paidSummary.paidCount} lançamento(s)</span>
        </div>
        <div className="card flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500">Falta pagar</p>
            <p className="text-lg font-semibold text-red-600">{formatBRL(paidSummary.pendingTotal)}</p>
          </div>
          <span className="text-xs text-slate-400">{paidSummary.pendingCount} lançamento(s)</span>
        </div>
      </div>

      <form onSubmit={handleCreate} className="card grid sm:grid-cols-2 md:grid-cols-7 gap-3 items-end">
        <div className="md:col-span-2">
          <label className="label">Categoria</label>
          <select
            className="input"
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPaidWith(defaultPaidWith(categories.find((c) => c.id === e.target.value)?.group_type));
            }}
          >
            {GROUPS.map((g) => (
              <optgroup key={g.key} label={g.label}>
                {categoriesByGroup[g.key].map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>

        <div>
          <label className="label">Valor (R$)</label>
          <input
            className="input"
            inputMode="decimal"
            placeholder="0,00"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Data</label>
          <input
            className="input"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </div>

        <div>
          <label className="label">Pago com</label>
          <select
            className="input"
            value={paidWith}
            onChange={(e) => setPaidWith(e.target.value as PaidWith | "")}
          >
            <option value="">Não informado</option>
            {PAID_WITH.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="label">Observação (opcional)</label>
          <input
            className="input"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ex.: mercado da semana"
          />
        </div>

        <div className="flex items-center gap-2">
          <input
            id="paid"
            type="checkbox"
            checked={paid}
            onChange={(e) => setPaid(e.target.checked)}
            className="h-4 w-4"
          />
          <label htmlFor="paid" className="text-sm text-slate-600">
            Pago
          </label>
        </div>

        <div className="sm:col-span-2 md:col-span-7 flex items-center gap-3">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? "Salvando..." : "Adicionar despesa"}
          </button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : (
        <>
          {syncing && (
            <p className="text-xs text-slate-400">Preenchendo contas fixas do mês...</p>
          )}
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
            {GROUPS.map((g) => (
              <ExpenseGroupTable
                key={g.key}
                title={g.label}
                color={g.color}
                expenses={grouped[g.key]}
                onTogglePaid={togglePaid}
                onDelete={handleDelete}
                onUpdateAmount={updateAmount}
                onUpdate={updateExpense}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ExpenseGroupTable({
  title,
  color,
  expenses,
  onTogglePaid,
  onDelete,
  onUpdateAmount,
  onUpdate,
}: {
  title: string;
  color: string;
  expenses: ExpenseView[];
  onTogglePaid: (e: ExpenseView) => void;
  onDelete: (id: string) => void;
  onUpdateAmount: (id: string, value: number) => void;
  onUpdate: (id: string, patch: { paid_with?: PaidWith | null; reimbursed?: boolean }) => void;
}) {
  const total = expenses.reduce((sum, e) => sum + Number(e.amount), 0);

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-3">
        <h2 className="font-medium text-slate-900 flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
          {title}
        </h2>
        <span className="text-sm font-semibold text-slate-700">{formatBRL(total)}</span>
      </div>
      <ul className="space-y-2 max-h-[460px] overflow-y-auto">
        {expenses.map((e) => (
          <li
            key={e.id}
            className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: e.color }} />
                <span className="text-sm text-slate-800 truncate">{e.category_name}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {new Date(e.expense_date + "T00:00:00").toLocaleDateString("pt-BR")}
                {e.note ? ` · ${e.note}` : ""}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                <select
                  className="rounded border border-slate-200 px-1 py-0.5 text-[11px] text-slate-500"
                  value={e.paid_with ?? ""}
                  onChange={(ev) => onUpdate(e.id, { paid_with: (ev.target.value || null) as PaidWith | null })}
                  title="De onde saiu o dinheiro"
                >
                  <option value="">Pago com: ?</option>
                  {PAID_WITH.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.label}
                    </option>
                  ))}
                </select>
                {isPersonalPaidByCompany(e) && (
                  <span className="text-[10px] font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">
                    mistura PF/PJ
                  </span>
                )}
                {isCompanyPaidByPerson(e) && (
                  <button
                    onClick={() => onUpdate(e.id, { reimbursed: !e.reimbursed })}
                    className={`text-[10px] font-medium rounded px-1.5 py-0.5 border ${
                      e.reimbursed
                        ? "text-green-700 bg-green-50 border-green-200"
                        : "text-amber-700 bg-amber-50 border-amber-200"
                    }`}
                    title="Gasto da empresa pago com dinheiro pessoal"
                  >
                    {e.reimbursed ? "Reembolsado" : "Avaner deve reembolsar"}
                  </button>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditableAmount value={Number(e.amount)} onSave={(v) => onUpdateAmount(e.id, v)} />
              <button
                onClick={() => onTogglePaid(e)}
                className={`text-xs rounded px-2 py-1 border ${
                  e.paid
                    ? "border-green-200 text-green-700 bg-green-50"
                    : "border-slate-200 text-slate-500"
                }`}
              >
                {e.paid ? "Pago" : "Pendente"}
              </button>
              <button
                onClick={() => onDelete(e.id)}
                className="text-xs text-red-500 hover:text-red-700"
              >
                Excluir
              </button>
            </div>
          </li>
        ))}
        {expenses.length === 0 && (
          <p className="text-sm text-slate-400">Nenhuma despesa lançada neste mês.</p>
        )}
      </ul>
    </div>
  );
}

function EditableAmount({ value, onSave }: { value: number; onSave: (value: number) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  function commit() {
    const parsed = Number(draft.replace(",", "."));
    setEditing(false);
    if (!isNaN(parsed) && parsed >= 0 && parsed !== value) {
      onSave(parsed);
    } else {
      setDraft(String(value));
    }
  }

  if (editing) {
    return (
      <input
        autoFocus
        className="input py-1 w-24 text-sm text-right"
        inputMode="decimal"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(String(value));
            setEditing(false);
          }
        }}
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      className="text-sm font-medium text-slate-700 hover:underline"
      title="Clique para editar o valor"
    >
      {formatBRL(value)}
    </button>
  );
}
