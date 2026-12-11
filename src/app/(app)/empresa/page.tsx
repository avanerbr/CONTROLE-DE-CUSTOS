"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import MonthPicker from "@/components/MonthPicker";
import BillCard, { AddBill } from "@/components/BillCard";
import CommissionCard from "@/components/CommissionCard";
import { EditableMoney, MoneyInput, PaidCheck, StepHeader, formatNumber } from "@/components/ui";
import { currentMonthRef, formatBRL, formatMonthLabel } from "@/lib/utils";
import { useFaturamentoMedio, useMonthData } from "@/lib/useFinanceData";
import { addBill, upsertRetirada } from "@/lib/actions";
import { DRE_LINES, computeMonth, fatorR, isCommission, ownerOf, parseMoney, pct, PEOPLE } from "@/lib/finance";
import type { DreLine, FinanceSettings, Person, RetiradaKind } from "@/types/database";

export default function EmpresaPage() {
  const [month, setMonth] = useState(currentMonthRef());
  const { expenses, incomes, retiradas, categories, settings, loading, error, reload } = useMonthData(month);
  const [newLine, setNewLine] = useState<DreLine>("operacao");
  const media = useFaturamentoMedio();

  const r = useMemo(() => computeMonth(expenses, incomes, retiradas, settings), [expenses, incomes, retiradas, settings]);
  const avaner = expenses.filter((e) => ownerOf(e.group_type) === "empresa");
  const used = new Set(avaner.map((e) => e.category_id));
  const byLine = (l: DreLine) => avaner.filter((e) => (e.dre_line ?? "outros") === l && !isCommission(e));
  const comissoes = avaner.filter(isCommission);
  const lineTotal = (l: DreLine) =>
    avaner.filter((e) => (e.dre_line ?? "outros") === l).reduce((s, e) => s + Number(e.amount), 0);
  const impostos = byLine("impostos");

  async function lancarDas() {
    await addBill({
      owner: "empresa",
      name: "Simples Nacional (DAS)",
      amount: Math.round(r.impostosEstimados * 100) / 100,
      month,
      categories,
      dreLine: "impostos",
      recurring: true,
    });
    reload();
  }

  return (
    <div className="space-y-6">
      <StepHeader
        step={2}
        title="Avaner: gastos e pró-labore"
        subtitle="O DRE da empresa, editável. Clique em qualquer valor para mudar. Aqui ficam só os gastos da Avaner e o pró-labore que ela paga para vocês."
        right={<MonthPicker value={month} onChange={setMonth} />}
        prev={{ href: "/faturamento", label: "Passo 1: Faturamento" }}
        next={{ href: "/contas", label: "Passo 3: Contas de cada um" }}
      />

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="grid lg:grid-cols-3 gap-6 items-start">
        <div className="card lg:col-span-2 space-y-4">
          <Line label="Faturamento" value={r.faturamento} strong tone="green">
            <Link href="/faturamento" className="text-xs text-slate-400 hover:text-slate-700 underline">
              editar no passo 1
            </Link>
          </Line>

          <Section title="(−) Simples Nacional (DAS)" total={r.impostos}>
            {impostos.map((e) => (
              <BillCard key={e.id} e={e} onChanged={reload} />
            ))}
            {impostos.length === 0 && (
              <div className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm">
                <span className="text-slate-500">
                  Simples estimado ({Number(settings.aliquota_simples)}% do faturamento)
                </span>
                <span className="flex items-center gap-2">
                  <span className="font-medium">{formatBRL(r.impostosEstimados)}</span>
                  {r.faturamento > 0 && (
                    <button className="btn-secondary py-1 text-xs" onClick={lancarDas}>
                      Lançar DAS
                    </button>
                  )}
                </span>
              </div>
            )}
          </Section>

          {DRE_LINES.filter((l) => l.key !== "impostos" && (byLine(l.key).length > 0 || l.key === "equipe")).map((l) => (
            <Section key={l.key} title={`(−) ${l.label}`} total={lineTotal(l.key)}>
              {l.key === "equipe" && (
                <CommissionCard items={comissoes} month={month} categories={categories} onChanged={reload} />
              )}
              {byLine(l.key).map((e) => (
                <BillCard key={e.id} e={e} onChanged={reload} />
              ))}
              <AddBill owner="empresa" month={month} categories={categories} usedCategoryIds={used} dreLine={l.key} onAdded={reload} compact />
            </Section>
          ))}

          <div className="rounded-lg bg-slate-50 p-3 space-y-2">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Novo gasto da Avaner em:</span>
              <select className="sel" value={newLine} onChange={(e) => setNewLine(e.target.value as DreLine)}>
                {DRE_LINES.filter((l) => l.key !== "impostos").map((l) => (
                  <option key={l.key} value={l.key}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
            <AddBill owner="empresa" month={month} categories={categories} usedCategoryIds={used} dreLine={newLine} onAdded={reload} />
          </div>

          <Line label="= Resultado da operação" value={r.resultadoOperacao} strong divider />

          <Section title="(−) Pró-labore" total={r.proLabore.michael + r.proLabore.jamille}>
            {PEOPLE.map((p) => (
              <ProLaboreBlock
                key={p.key}
                person={p.key}
                label={p.label}
                month={month}
                rows={retiradas.filter((x) => x.person === p.key && x.kind === "pro_labore")}
                padrao={Number(p.key === "michael" ? settings.pro_labore_michael : settings.pro_labore_jamille)}
                onChanged={reload}
              />
            ))}
          </Section>

          {(r.distribuicao.michael + r.distribuicao.jamille + r.reembolso.michael + r.reembolso.jamille > 0) && (
            <Section
              title="(−) Distribuição de lucro e reembolsos"
              total={r.distribuicao.michael + r.distribuicao.jamille + r.reembolso.michael + r.reembolso.jamille}
            >
              {retiradas
                .filter((x) => x.kind !== "pro_labore")
                .map((x) => (
                  <RetiradaRow
                    key={x.id}
                    label={`${x.kind === "distribuicao" ? "Lucro" : "Reembolso"} ${x.person === "michael" ? "Michael" : "Jamille"}`}
                    person={x.person}
                    kind={x.kind}
                    month={month}
                    retiradas={[x]}
                    planned={0}
                    onChanged={reload}
                  />
                ))}
            </Section>
          )}

          {r.reserva > 0 && <Line label={`(−) Reserva (${Number(settings.reserva_pct)}%)`} value={-r.reserva} />}

          <div className="rounded-xl bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
            <span className="font-medium">= Fica na Avaner em {formatMonthLabel(month)}</span>
            <span className={`text-xl font-semibold ${r.ficaNaAvaner < 0 ? "text-red-300" : "text-green-300"}`}>
              {formatBRL(r.ficaNaAvaner)}
            </span>
          </div>

          <ExtraRetirada month={month} onChanged={reload} />

          {loading && <p className="text-xs text-slate-400">Atualizando...</p>}
        </div>

        <PadraoCard settings={settings} faturamentoMes={r.faturamento} media={media} onSaved={reload} />
      </div>
    </div>
  );
}

function Line({
  label,
  value,
  strong,
  divider,
  tone,
  children,
}: {
  label: string;
  value: number;
  strong?: boolean;
  divider?: boolean;
  tone?: "green";
  children?: React.ReactNode;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 ${divider ? "border-t border-slate-200 pt-3" : ""}`}>
      <span className={`text-sm ${strong ? "font-semibold text-slate-900" : "text-slate-600"}`}>
        {label} {children}
      </span>
      <span
        className={`whitespace-nowrap ${strong ? "font-semibold" : ""} ${
          tone === "green" ? "text-green-700" : value < 0 ? "text-red-600" : "text-slate-900"
        }`}
      >
        {formatBRL(value)}
      </span>
    </div>
  );
}

function Section({ title, total, children }: { title: string; total: number; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-sm">
        <span className="font-medium text-slate-700">{title}</span>
        <span className="text-slate-700">{formatBRL(total)}</span>
      </div>
      <div className="space-y-1.5 pl-2 border-l-2 border-slate-100">{children}</div>
    </div>
  );
}

function RetiradaRow({
  label,
  person,
  kind,
  month,
  retiradas,
  planned,
  onChanged,
}: {
  label: string;
  person: Person;
  kind: RetiradaKind;
  month: string;
  retiradas: { id: string; person: Person; kind: RetiradaKind; amount: number; paid: boolean }[];
  planned: number;
  onChanged: () => void;
}) {
  const row = retiradas.find((x) => x.person === person && x.kind === kind);
  const supabase = createClient();

  if (!row) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 px-3 py-2 text-sm">
        <span className="text-slate-500">{label} — não lançado</span>
        <button
          className="btn-secondary py-1 text-xs"
          onClick={async () => {
            await upsertRetirada({ person, kind, amount: planned, month });
            onChanged();
          }}
        >
          Lançar {formatBRL(planned)}
        </button>
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 rounded-lg border bg-white px-3 py-2 ${row.paid ? "border-slate-100 opacity-70" : "border-slate-200"}`}>
      <PaidCheck
        paid={row.paid}
        onToggle={async () => {
          await upsertRetirada({ id: row.id, person, kind, amount: Number(row.amount), month, paid: !row.paid });
          onChanged();
        }}
      />
      <span className="flex-1 text-sm text-slate-800">{label}</span>
      <EditableMoney
        value={Number(row.amount)}
        onSave={async (v) => {
          await upsertRetirada({ id: row.id, person, kind, amount: v, month });
          onChanged();
        }}
      />
      <button
        className="px-1.5 text-xs text-slate-400 hover:text-red-600"
        title="Apagar"
        onClick={async () => {
          if (!confirm("Apagar este lançamento?")) return;
          await supabase.from("retiradas").delete().eq("id", row.id);
          onChanged();
        }}
      >
        ✕
      </button>
    </div>
  );
}

/** Pró-labore de uma pessoa no mês: padrão x pago, com um ou mais pagamentos e observação em cada um. */
function ProLaboreBlock({
  person,
  label,
  month,
  rows,
  padrao,
  onChanged,
}: {
  person: Person;
  label: string;
  month: string;
  rows: { id: string; amount: number; paid: boolean; note: string | null; withdrawal_date: string }[];
  padrao: number;
  onChanged: () => void;
}) {
  const supabase = createClient();
  const [adding, setAdding] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");

  const pago = rows.filter((r) => r.paid).reduce((s, r) => s + Number(r.amount), 0);
  const previsto = rows.filter((r) => !r.paid).reduce((s, r) => s + Number(r.amount), 0);
  const diff = pago - padrao;

  async function addPayment(ev: React.FormEvent) {
    ev.preventDefault();
    const v = parseMoney(amount);
    if (v <= 0) return;
    // Se ainda existe o "previsto" automático (não pago), o primeiro pagamento ocupa o lugar dele.
    const pending = rows.find((r) => !r.paid);
    if (pending) {
      await upsertRetirada({ id: pending.id, person, kind: "pro_labore", amount: v, month, paid: true, note: note || null });
    } else {
      await upsertRetirada({ person, kind: "pro_labore", amount: v, month, paid: true, note: note || null });
    }
    setAmount("");
    setNote("");
    setAdding(false);
    onChanged();
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <span className="text-sm font-medium text-slate-900">Pró-labore {label}</span>
        <span className="text-xs text-slate-500">
          Padrão <span className="font-medium text-slate-700">{formatBRL(padrao)}</span> · Pago{" "}
          <span className="font-medium text-slate-900">{formatBRL(pago)}</span>
        </span>
      </div>

      {rows.map((r) => (
        <div key={r.id} className={`flex items-center gap-2 rounded-md px-2 py-1.5 ${r.paid ? "bg-slate-50" : "border border-dashed border-slate-300"}`}>
          <PaidCheck
            paid={r.paid}
            onToggle={async () => {
              await upsertRetirada({ id: r.id, person, kind: "pro_labore", amount: Number(r.amount), month, paid: !r.paid });
              onChanged();
            }}
          />
          <span className="text-xs text-slate-400 w-12 shrink-0">
            {r.paid ? new Date(r.withdrawal_date + "T00:00:00").toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) : "a pagar"}
          </span>
          <input
            className="flex-1 min-w-0 bg-transparent text-xs text-slate-600 placeholder:text-slate-300 focus:outline-none focus:bg-white focus:ring-1 focus:ring-slate-300 rounded px-1 py-0.5"
            defaultValue={r.note ?? ""}
            placeholder="observação (ex.: adiantamento, dinheiro urgente...)"
            onBlur={async (e) => {
              if ((e.target.value || null) !== r.note) {
                await upsertRetirada({ id: r.id, person, kind: "pro_labore", amount: Number(r.amount), month, note: e.target.value || null });
                onChanged();
              }
            }}
          />
          <EditableMoney
            value={Number(r.amount)}
            onSave={async (v) => {
              await upsertRetirada({ id: r.id, person, kind: "pro_labore", amount: v, month });
              onChanged();
            }}
          />
          <button
            className="px-1 text-xs text-slate-400 hover:text-red-600"
            title="Apagar"
            onClick={async () => {
              if (!confirm("Apagar este pagamento?")) return;
              await supabase.from("retiradas").delete().eq("id", r.id);
              onChanged();
            }}
          >
            ✕
          </button>
        </div>
      ))}

      {adding ? (
        <form onSubmit={addPayment} className="flex flex-wrap items-center gap-2">
          <MoneyInput value={amount} onChange={setAmount} className="w-40" autoFocus />
          <input className="input py-1.5 flex-1 min-w-[160px]" placeholder="Observação (opcional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn-primary py-1.5 text-xs">Salvar pagamento</button>
          <button type="button" className="text-xs text-slate-500" onClick={() => setAdding(false)}>
            cancelar
          </button>
        </form>
      ) : (
        <button className="text-xs text-slate-600 underline" onClick={() => setAdding(true)}>
          + Registrar pagamento
        </button>
      )}

      {(pago > 0 || previsto === 0) && padrao > 0 && diff !== 0 && (
        <p className={`text-xs rounded-md px-2 py-1 ${diff > 0 ? "bg-amber-50 text-amber-800" : "bg-slate-50 text-slate-600"}`}>
          {diff > 0
            ? `Recebeu ${formatBRL(diff)} acima do padrão neste mês. Explique na observação do pagamento.`
            : `Faltam ${formatBRL(-diff)} para completar o padrão.`}
        </p>
      )}
      {pago > 0 && diff === 0 && <p className="text-xs text-green-700">✓ Pago exatamente o padrão.</p>}
    </div>
  );
}

function ExtraRetirada({ month, onChanged }: { month: string; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [person, setPerson] = useState<Person>("michael");
  const [kind, setKind] = useState<RetiradaKind>("distribuicao");
  const [amount, setAmount] = useState("");

  if (!open) {
    return (
      <button className="text-xs text-slate-500 underline" onClick={() => setOpen(true)}>
        + Lançar distribuição de lucro ou reembolso
      </button>
    );
  }
  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = parseMoney(amount);
        if (v <= 0) return;
        await upsertRetirada({ person, kind, amount: v, month, paid: true });
        setAmount("");
        setOpen(false);
        onChanged();
      }}
    >
      <select className="sel" value={kind} onChange={(e) => setKind(e.target.value as RetiradaKind)}>
        <option value="distribuicao">Distribuição de lucro</option>
        <option value="reembolso">Reembolso (pagou algo da Avaner)</option>
      </select>
      <select className="sel" value={person} onChange={(e) => setPerson(e.target.value as Person)}>
        <option value="michael">Michael</option>
        <option value="jamille">Jamille</option>
      </select>
      <MoneyInput value={amount} onChange={setAmount} className="w-40" />
      <button className="btn-primary py-1 text-xs">Lançar</button>
      <button type="button" className="text-xs text-slate-500" onClick={() => setOpen(false)}>
        cancelar
      </button>
    </form>
  );
}

function PadraoCard({
  settings,
  faturamentoMes,
  media,
  onSaved,
}: {
  settings: FinanceSettings;
  faturamentoMes: number;
  media: { valor: number; meses: number };
  onSaved: () => void;
}) {
  const supabase = createClient();
  const [saved, setSaved] = useState(false);

  async function save(patch: Partial<FinanceSettings>) {
    await supabase.from("finance_settings").upsert({ id: 1, ...patch });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    onSaved();
  }

  const base = media.valor || faturamentoMes;
  const pl = Number(settings.pro_labore_michael) + Number(settings.pro_labore_jamille);
  const fr = fatorR(pl, base);

  const field = (label: string, key: keyof FinanceSettings, kind: "money" | "pct") => (
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm text-slate-600">{label}</span>
      <span className="relative">
        {kind === "money" && (
          <span className="absolute left-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">R$</span>
        )}
        <input
          key={`${key}-${settings[key]}`}
          className={`rounded-md border border-slate-200 py-1 text-sm text-right w-36 ${kind === "money" ? "pl-7 pr-2" : "pl-2 pr-6"}`}
          inputMode="decimal"
          defaultValue={
            settings[key] == null ? "" : kind === "money" ? formatNumber(Number(settings[key])) : String(settings[key]).replace(".", ",")
          }
          onBlur={(e) => {
            const v = parseMoney(e.target.value);
            if (kind === "money") e.target.value = v ? formatNumber(v) : "";
            if (v !== Number(settings[key] ?? 0)) save({ [key]: v } as Partial<FinanceSettings>);
          }}
        />
        {kind === "pct" && (
          <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-400 pointer-events-none">%</span>
        )}
      </span>
    </div>
  );

  return (
    <div className="card space-y-3 lg:sticky lg:top-28">
      <div className="flex items-center justify-between">
        <h2 className="font-medium text-slate-900">Padrão de todo mês</h2>
        {saved && <span className="text-xs text-green-700">salvo ✓</span>}
      </div>
      <p className="text-xs text-slate-500">
        É o que cada um deve receber por mês. Se num mês foi pago diferente, lance o valor real no pró-labore do
        mês — o padrão continua igual.
      </p>
      {field("Pró-labore Michael", "pro_labore_michael", "money")}
      {field("Pró-labore Jamille", "pro_labore_jamille", "money")}
      <div className="border-t border-slate-100 pt-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-slate-600">
            Faturamento médio
            <span className="block text-[11px] text-slate-400">
              {media.meses > 0 ? `automático: média dos últimos ${media.meses} mês(es) lançados` : "aparece quando houver meses lançados"}
            </span>
          </span>
          <span className="text-sm font-medium text-slate-800">{formatBRL(media.valor)}</span>
        </div>
        {field("Alíquota do Simples", "aliquota_simples", "pct")}
        {field("Reserva da empresa", "reserva_pct", "pct")}
      </div>
      <div className={`rounded-lg px-3 py-2 text-xs ${fr >= 0.28 ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
        <strong>Fator R: {pct(fr)}</strong>{" "}
        {fr >= 0.28
          ? "— pró-labores somam 28% ou mais do faturamento."
          : `— abaixo de 28% (precisaria de ${formatBRL(base * 0.28)}/mês somados).`}{" "}
        Só importa se a Avaner depender do Fator R para ficar no Anexo III — confirme com o contador.
      </div>
      <p className="text-xs text-slate-400">
        Valores brutos. Se isso é registrado como pró-labore (com INSS e IR) ou como retirada de lucro, quem
        define é o contador.
      </p>
    </div>
  );
}
