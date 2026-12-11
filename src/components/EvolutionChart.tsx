"use client";

import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatBRL } from "@/lib/utils";

export interface EvolutionPoint {
  label: string;
  faturamento: number;
  avaner: number;
  michael: number;
  jamille: number;
}

/** Por mês: quanto a Avaner faturou e quanto sobrou para a Avaner, o Michael e a Jamille. */
export default function EvolutionChart({ data }: { data: EvolutionPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
        <YAxis tick={{ fontSize: 11 }} tickFormatter={(v) => v.toLocaleString("pt-BR", { notation: "compact" })} />
        <Tooltip formatter={(value: number) => formatBRL(value)} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="faturamento" name="Faturamento" fill="#cbd5e1" radius={[4, 4, 0, 0]} />
        <Bar dataKey="avaner" name="Fica na Avaner" fill="#16a34a" radius={[4, 4, 0, 0]} />
        <Bar dataKey="michael" name="Sobra Michael" fill="#2563eb" radius={[4, 4, 0, 0]} />
        <Bar dataKey="jamille" name="Sobra Jamille" fill="#db2777" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
