"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { formatBRL } from "@/lib/utils";
import { parseMoney } from "@/lib/finance";

/** 12000 -> "12.000,00" */
export function formatNumber(n: number): string {
  return n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Campo de dinheiro com "R$" na frente; ao sair do campo formata como 12.000,00. */
export function MoneyInput({
  value,
  onChange,
  onCommit,
  placeholder = "0,00",
  className = "",
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onCommit?: (n: number) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className={`relative ${className}`}>
      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400 pointer-events-none">R$</span>
      <input
        autoFocus={autoFocus}
        className="input pl-9 text-right"
        inputMode="decimal"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const n = parseMoney(value);
          if (value.trim()) onChange(n > 0 ? formatNumber(n) : "");
          onCommit?.(n);
        }}
      />
    </div>
  );
}

/** Valor em R$ que vira campo de edição ao clicar. */
export function EditableMoney({
  value,
  onSave,
  className = "",
  placeholder = "R$ 0,00",
}: {
  value: number;
  onSave: (v: number) => void;
  className?: string;
  placeholder?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");

  function start() {
    setDraft(value ? formatNumber(value) : "");
    setEditing(true);
  }

  function commit() {
    setEditing(false);
    const n = parseMoney(draft);
    if (n >= 0 && n !== value) onSave(n);
  }

  if (editing) {
    return (
      <input
        autoFocus
        className={`rounded-md border border-slate-300 px-2 py-1 text-sm text-right w-28 ${className}`}
        inputMode="decimal"
        value={draft}
        placeholder={placeholder}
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
      type="button"
      onClick={start}
      className={`rounded-md px-1.5 py-0.5 text-sm font-medium hover:bg-slate-100 border border-transparent hover:border-slate-200 ${className}`}
      title="Clique para editar"
    >
      {formatBRL(value)}
    </button>
  );
}

/** Texto que vira campo de edição ao clicar. */
export function EditableText({
  value,
  onSave,
  className = "",
}: {
  value: string;
  onSave: (v: string) => void;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  function commit() {
    setEditing(false);
    const t = draft.trim();
    if (t && t !== value) onSave(t);
    else setDraft(value);
  }

  if (editing) {
    return (
      <input
        autoFocus
        className={`rounded-md border border-slate-300 px-2 py-0.5 text-sm w-full ${className}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          if (e.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      className={`text-left text-sm truncate hover:underline decoration-dotted ${className}`}
      title="Clique para renomear"
    >
      {value}
    </button>
  );
}

/** Caixinha de "pago". */
export function PaidCheck({ paid, onToggle }: { paid: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      className={`shrink-0 w-5 h-5 rounded border flex items-center justify-center text-[11px] ${
        paid ? "bg-green-600 border-green-600 text-white" : "border-slate-300 text-transparent hover:border-slate-500"
      }`}
      title={paid ? "Pago (clique para desmarcar)" : "Marcar como pago"}
    >
      ✓
    </button>
  );
}

/** Cabeçalho de cada passo, com setas para o passo anterior/seguinte. */
export function StepHeader({
  step,
  title,
  subtitle,
  prev,
  next,
  right,
}: {
  step?: number;
  title: string;
  subtitle: string;
  prev?: { href: string; label: string };
  next?: { href: string; label: string };
  right?: React.ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          {step && (
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Passo {step} de 3</p>
          )}
          <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500 max-w-2xl">{subtitle}</p>
        </div>
        {right}
      </div>
      {(prev || next) && (
        <div className="flex items-center justify-between text-sm">
          {prev ? (
            <Link href={prev.href} className="text-slate-500 hover:text-slate-900">
              ← {prev.label}
            </Link>
          ) : (
            <span />
          )}
          {next && (
            <Link href={next.href} className="btn-primary py-1.5">
              {next.label} →
            </Link>
          )}
        </div>
      )}
    </div>
  );
}

export function Money({ v, className = "" }: { v: number; className?: string }) {
  return <span className={`whitespace-nowrap ${v < 0 ? "text-red-600" : ""} ${className}`}>{formatBRL(v)}</span>;
}
