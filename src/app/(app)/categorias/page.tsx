"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { Category, DreLine, GroupType } from "@/types/database";
import { DRE_LINES, GROUPS } from "@/lib/finance";
import { formatBRL } from "@/lib/utils";

const DEFAULT_COLORS = ["#2563eb", "#16a34a", "#f97316", "#8b5cf6", "#ec4899", "#0ea5e9", "#dc2626"];

export default function CategoriasPage() {
  const supabase = createClient();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [groupType, setGroupType] = useState<GroupType>("empresa");
  const [dreLine, setDreLine] = useState<DreLine>("operacao");
  const [recurring, setRecurring] = useState(true);
  const [budget, setBudget] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");

  async function loadCategories() {
    setLoading(true);
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("group_type", { ascending: true })
      .order("name", { ascending: true });

    if (!error && data) setCategories(data as Category[]);
    setLoading(false);
  }

  useEffect(() => {
    loadCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setError(null);

    const color = DEFAULT_COLORS[categories.length % DEFAULT_COLORS.length];
    const budgetValue = budget ? Number(budget.replace(",", ".")) : null;

    const { error } = await supabase.from("categories").insert({
      name: name.trim(),
      group_type: groupType,
      recurring,
      color,
      dre_line: groupType === "empresa" ? dreLine : null,
      budget: budgetValue && budgetValue > 0 ? budgetValue : null,
    });

    setSaving(false);

    if (error) {
      setError("Não foi possível criar a categoria.");
      return;
    }

    setName("");
    setBudget("");
    loadCategories();
  }

  async function update(id: string, patch: Partial<Category>) {
    setCategories((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    await supabase.from("categories").update(patch).eq("id", id);
  }

  async function handleMove(c: Category, g: GroupType) {
    if (
      !confirm(
        `Mover "${c.name}" para "${GROUPS.find((x) => x.key === g)?.label}"? Os lançamentos antigos dessa categoria vão junto.`
      )
    )
      return;
    await update(c.id, {
      group_type: g,
      dre_line: g === "empresa" ? c.dre_line ?? "outros" : null,
    });
  }

  async function handleArchive(id: string, archived: boolean) {
    await supabase.from("categories").update({ archived: !archived }).eq("id", id);
    loadCategories();
  }

  async function handleDelete(id: string) {
    if (!confirm("Excluir esta categoria e todas as despesas lançadas nela?")) return;
    await supabase.from("categories").delete().eq("id", id);
    loadCategories();
  }

  async function saveEditing(id: string) {
    const trimmed = editingName.trim();
    setEditingId(null);
    if (!trimmed) return;
    await update(id, { name: trimmed });
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Categorias</h1>
        <p className="text-sm text-slate-500">
          Cada conta fica no lugar certo: <strong>Avaner</strong> (só o que é da empresa),{" "}
          <strong>Casa</strong> (contas do casal), <strong>Pessoal</strong> de cada um e{" "}
          <strong>Investimentos</strong>. O <strong>teto</strong> é o máximo que vocês querem gastar
          por mês naquela categoria: passou, o Dashboard avisa.
        </p>
      </div>

      <form onSubmit={handleCreate} className="card flex flex-wrap items-end gap-3">
        <div className="flex-1 min-w-[200px]">
          <label className="label">Nome da categoria</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex.: Farmácia, Combustível..."
          />
        </div>
        <div>
          <label className="label">Grupo</label>
          <select
            className="input"
            value={groupType}
            onChange={(e) => setGroupType(e.target.value as GroupType)}
          >
            {GROUPS.map((g) => (
              <option key={g.key} value={g.key}>
                {g.label}
              </option>
            ))}
          </select>
        </div>
        {groupType === "empresa" && (
          <div>
            <label className="label">Linha do DRE</label>
            <select className="input" value={dreLine} onChange={(e) => setDreLine(e.target.value as DreLine)}>
              {DRE_LINES.map((l) => (
                <option key={l.key} value={l.key}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>
        )}
        <div>
          <label className="label">Tipo</label>
          <select
            className="input"
            value={recurring ? "1" : "0"}
            onChange={(e) => setRecurring(e.target.value === "1")}
          >
            <option value="1">Conta fixa mensal</option>
            <option value="0">Gasto avulso / diário</option>
          </select>
        </div>
        <div className="w-32">
          <label className="label">Teto/mês (opcional)</label>
          <input
            className="input"
            inputMode="decimal"
            value={budget}
            onChange={(e) => setBudget(e.target.value)}
            placeholder="R$"
          />
        </div>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? "Salvando..." : "Adicionar"}
        </button>
        {error && <p className="text-sm text-red-600 w-full">{error}</p>}
      </form>

      {loading ? (
        <p className="text-sm text-slate-500">Carregando...</p>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">
          {GROUPS.map((g) => (
            <div key={g.key} className="card">
              <h2 className="font-medium text-slate-900 mb-3 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: g.color }} />
                {g.label}
              </h2>
              <ul className="space-y-2">
                {categories
                  .filter((c) => c.group_type === g.key)
                  .map((c) => (
                    <li
                      key={c.id}
                      className={`rounded-lg border border-slate-100 px-3 py-2 space-y-2 ${
                        c.archived ? "opacity-50" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {editingId === c.id ? (
                          <input
                            autoFocus
                            className="input flex-1 py-1"
                            value={editingName}
                            onChange={(e) => setEditingName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") saveEditing(c.id);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            onBlur={() => saveEditing(c.id)}
                          />
                        ) : (
                          <div
                            className="flex items-center gap-2 min-w-0 cursor-pointer flex-1"
                            onClick={() => {
                              setEditingId(c.id);
                              setEditingName(c.name);
                            }}
                            title="Clique para renomear"
                          >
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: c.color }}
                            />
                            <span className="text-sm text-slate-800 truncate">{c.name}</span>
                            {!c.recurring && (
                              <span className="text-[10px] uppercase tracking-wide text-slate-400 border border-slate-200 rounded px-1.5 py-0.5 shrink-0">
                                avulso
                              </span>
                            )}
                          </div>
                        )}
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleArchive(c.id, c.archived)}
                            className="text-xs text-slate-500 hover:text-slate-800 px-1.5 py-1"
                          >
                            {c.archived ? "Reativar" : "Arquivar"}
                          </button>
                          <button
                            onClick={() => handleDelete(c.id)}
                            className="text-xs text-red-500 hover:text-red-700 px-1.5 py-1"
                          >
                            Excluir
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          className="rounded border border-slate-200 px-1.5 py-1 text-xs text-slate-600"
                          value={c.group_type}
                          onChange={(e) => handleMove(c, e.target.value as GroupType)}
                          title="Mover para outro grupo"
                        >
                          {GROUPS.map((x) => (
                            <option key={x.key} value={x.key}>
                              {x.short}
                            </option>
                          ))}
                        </select>
                        {c.group_type === "empresa" && (
                          <select
                            className="rounded border border-slate-200 px-1.5 py-1 text-xs text-slate-600"
                            value={c.dre_line ?? "outros"}
                            onChange={(e) => update(c.id, { dre_line: e.target.value as DreLine })}
                            title="Linha do DRE"
                          >
                            {DRE_LINES.map((l) => (
                              <option key={l.key} value={l.key}>
                                {l.label}
                              </option>
                            ))}
                          </select>
                        )}
                        <BudgetInput
                          value={c.budget}
                          onSave={(v) => update(c.id, { budget: v })}
                        />
                      </div>
                    </li>
                  ))}
                {categories.filter((c) => c.group_type === g.key).length === 0 && (
                  <p className="text-sm text-slate-400">Nenhuma categoria ainda.</p>
                )}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BudgetInput({ value, onSave }: { value: number | null; onSave: (v: number | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ? String(value) : "");

  useEffect(() => setDraft(value ? String(value) : ""), [value]);

  function commit() {
    setEditing(false);
    const n = draft.trim() ? Number(draft.replace(",", ".")) : null;
    if (n !== null && (isNaN(n) || n < 0)) return setDraft(value ? String(value) : "");
    const next = n && n > 0 ? n : null;
    if (next !== value) onSave(next);
  }

  if (editing) {
    return (
      <input
        autoFocus
        className="rounded border border-slate-300 px-1.5 py-1 text-xs w-24"
        inputMode="decimal"
        value={draft}
        placeholder="Teto R$"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") setEditing(false);
        }}
      />
    );
  }

  return (
    <button
      onClick={() => setEditing(true)}
      className="rounded border border-dashed border-slate-300 px-1.5 py-1 text-slate-500 hover:text-slate-800"
      title="Teto de gasto por mês"
    >
      {value ? `Teto ${formatBRL(Number(value))}` : "+ teto"}
    </button>
  );
}
