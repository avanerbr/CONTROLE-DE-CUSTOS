"use client";

import { useState } from "react";
import type { Category, DreLine, ExpenseView, Kind, Owner, PaidWith } from "@/types/database";
import { DRE_LINES, KINDS, OWNERS, PAID_WITH, mixLabel, ownerOf, parseMoney } from "@/lib/finance";
import { addBill, deleteExpense, moveCategory, updateCategory, updateExpense } from "@/lib/actions";
import { EditableMoney, EditableText, PaidCheck } from "@/components/ui";

/** Um cartão de conta do mês: nome, valor, pago e (no ⋯) os detalhes. */
export default function BillCard({
  e,
  onChanged,
  draggable = false,
  showMove = true,
}: {
  e: ExpenseView;
  onChanged: () => void;
  draggable?: boolean;
  showMove?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const owner = ownerOf(e.group_type);
  const mix = mixLabel(e);
  const overBudget = e.budget && Number(e.budget) > 0 && Number(e.amount) > Number(e.budget);

  async function run(p: Promise<unknown>) {
    await p;
    onChanged();
  }

  return (
    <div
      draggable={draggable}
      onDragStart={(ev) => {
        ev.dataTransfer.setData("text/category", JSON.stringify({ id: e.category_id, kind: e.kind, dre_line: e.dre_line }));
        ev.dataTransfer.effectAllowed = "move";
      }}
      className={`rounded-lg border bg-white px-3 py-2 ${draggable ? "cursor-grab active:cursor-grabbing" : ""} ${
        e.paid ? "border-slate-100 opacity-70" : "border-slate-200"
      }`}
    >
      <div className="flex items-center gap-2">
        <PaidCheck paid={e.paid} onToggle={() => run(updateExpense(e.id, { paid: !e.paid }))} />
        <div className="min-w-0 flex-1">
          <EditableText
            value={e.category_name}
            onSave={(v) => run(updateCategory(e.category_id, { name: v }))}
            className={`text-slate-800 max-w-full ${e.paid ? "line-through decoration-slate-300" : ""}`}
          />
        </div>
        <EditableMoney
          value={Number(e.amount)}
          onSave={(v) => run(updateExpense(e.id, { amount: v }))}
          className={overBudget ? "text-amber-700" : "text-slate-800"}
        />
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="shrink-0 px-1.5 text-slate-400 hover:text-slate-800"
          title="Mais opções"
        >
          ⋯
        </button>
      </div>

      {(mix || overBudget || e.note || e.recurring) && !open && (
        <div className="flex flex-wrap items-center gap-1.5 mt-1 pl-7">
          {e.recurring && <Tag>fixa</Tag>}
          {overBudget && <Tag tone="amber">passou do teto</Tag>}
          {mix && <Tag tone={mix === "Reembolsado" ? "green" : "red"}>{mix}</Tag>}
          {e.note && <span className="text-[11px] text-slate-400 truncate">{e.note}</span>}
        </div>
      )}

      {open && (
        <div className="mt-2 pl-7 grid gap-2 text-xs">
          {showMove && (
            <Field label="Quem paga">
              <select
                className="sel"
                value={owner}
                onChange={(ev) => run(moveCategory({ id: e.category_id, kind: e.kind, dre_line: e.dre_line }, ev.target.value as Owner))}
              >
                {OWNERS.map((o) => (
                  <option key={o.key} value={o.key}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {owner === "empresa" ? (
            <Field label="Linha do DRE">
              <select
                className="sel"
                value={e.dre_line ?? "outros"}
                onChange={(ev) => run(updateCategory(e.category_id, { dre_line: ev.target.value as DreLine }))}
              >
                {DRE_LINES.map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Tipo">
              <select
                className="sel"
                value={e.kind ?? "pessoal"}
                onChange={(ev) => run(updateCategory(e.category_id, { kind: ev.target.value as Kind }))}
              >
                {KINDS.filter((k) => k.key !== "empresa").map((k) => (
                  <option key={k.key} value={k.key}>
                    {k.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="Pago com">
            <select
              className="sel"
              value={e.paid_with ?? ""}
              onChange={(ev) => run(updateExpense(e.id, { paid_with: (ev.target.value || null) as PaidWith | null }))}
            >
              <option value="">Não informado</option>
              {PAID_WITH.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </Field>
          {mix && owner === "empresa" && (
            <Field label="Reembolso">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={e.reimbursed}
                  onChange={() => run(updateExpense(e.id, { reimbursed: !e.reimbursed }))}
                />
                Avaner já devolveu
              </label>
            </Field>
          )}
          <Field label="Conta fixa">
            <label className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={e.recurring}
                onChange={() => run(updateCategory(e.category_id, { recurring: !e.recurring }))}
              />
              Repetir todo mês
            </label>
          </Field>
          <Field label="Teto/mês">
            <input
              className="sel w-28"
              inputMode="decimal"
              defaultValue={e.budget ? String(e.budget).replace(".", ",") : ""}
              placeholder="sem teto"
              onBlur={(ev) => {
                const n = parseMoney(ev.target.value);
                const next = n > 0 ? n : null;
                if (next !== (e.budget ? Number(e.budget) : null)) run(updateCategory(e.category_id, { budget: next }));
              }}
            />
          </Field>
          <Field label="Observação">
            <input
              className="sel w-full"
              defaultValue={e.note ?? ""}
              placeholder="opcional"
              onBlur={(ev) => {
                if ((ev.target.value || null) !== e.note) run(updateExpense(e.id, { note: ev.target.value || null }));
              }}
            />
          </Field>
          <div className="flex items-center gap-3 pt-1">
            <button
              type="button"
              className="text-red-600 hover:underline"
              onClick={() => {
                if (confirm("Apagar este lançamento deste mês?")) run(deleteExpense(e.id));
              }}
            >
              Apagar deste mês
            </button>
            <button
              type="button"
              className="text-slate-500 hover:underline"
              onClick={() => {
                if (confirm("Parar de usar esta conta? Ela some dos próximos meses (o histórico fica).")) {
                  run(updateCategory(e.category_id, { archived: true, recurring: false }));
                }
              }}
            >
              Encerrar conta
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-24 shrink-0 text-slate-400">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
    </div>
  );
}

function Tag({ children, tone = "slate" }: { children: React.ReactNode; tone?: "slate" | "amber" | "red" | "green" }) {
  const tones = {
    slate: "text-slate-500 bg-slate-50 border-slate-200",
    amber: "text-amber-700 bg-amber-50 border-amber-200",
    red: "text-red-700 bg-red-50 border-red-200",
    green: "text-green-700 bg-green-50 border-green-200",
  };
  return <span className={`text-[10px] font-medium rounded border px-1.5 py-0.5 ${tones[tone]}`}>{children}</span>;
}

/** Linha para lançar uma conta nova (ou uma conta existente) no mês. */
export function AddBill({
  owner,
  month,
  categories,
  usedCategoryIds,
  dreLine,
  onAdded,
  compact = false,
}: {
  owner: Owner;
  month: string;
  categories: Category[];
  usedCategoryIds: Set<string>;
  dreLine?: DreLine;
  onAdded: () => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [recurring, setRecurring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const suggestions = categories.filter(
    (c) => c.group_type === owner && !usedCategoryIds.has(c.id) && (!dreLine || (c.dre_line ?? "outros") === dreLine)
  );
  const listId = `sug-${owner}-${dreLine ?? "all"}`;

  async function save(ev: React.FormEvent) {
    ev.preventDefault();
    const value = parseMoney(amount);
    if (!name.trim()) return setErr("Digite o nome da conta.");
    setSaving(true);
    const error = await addBill({ owner, name, amount: value, month, categories, dreLine, recurring });
    setSaving(false);
    if (error) return setErr(error);
    setName("");
    setAmount("");
    setRecurring(false);
    setErr(null);
    setOpen(false);
    onAdded();
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full rounded-lg border border-dashed border-slate-300 text-slate-500 hover:text-slate-900 hover:border-slate-400 text-sm ${
          compact ? "py-1" : "py-2"
        }`}
      >
        + Adicionar conta
      </button>
    );
  }

  return (
    <form onSubmit={save} className="rounded-lg border border-slate-300 bg-white p-2 space-y-2">
      <input
        autoFocus
        className="input py-1.5"
        placeholder="Nome (ex.: Mercado, Energia, Curso X)"
        list={listId}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <datalist id={listId}>
        {suggestions.map((c) => (
          <option key={c.id} value={c.name} />
        ))}
      </datalist>
      <div className="flex items-center gap-2">
        <input
          className="input py-1.5"
          inputMode="decimal"
          placeholder="Valor R$"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <label className="flex items-center gap-1 text-xs text-slate-500 whitespace-nowrap">
          <input type="checkbox" checked={recurring} onChange={(e) => setRecurring(e.target.checked)} />
          todo mês
        </label>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" className="btn-primary py-1.5 text-xs" disabled={saving}>
          {saving ? "Salvando..." : "Lançar"}
        </button>
        <button type="button" className="btn-secondary py-1.5 text-xs" onClick={() => setOpen(false)}>
          Cancelar
        </button>
      </div>
    </form>
  );
}
