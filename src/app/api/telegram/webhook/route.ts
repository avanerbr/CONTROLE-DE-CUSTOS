import { NextRequest, NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceClient } from "@/lib/supabase/service";
import { tgSend, tgEdit, tgAnswer } from "@/lib/telegram";
import {
  parseBase,
  resolveCategoria,
  catComissoes,
  salvarPayload,
  resumoPayload,
  relatorioMes,
  type Payload,
} from "@/lib/finance-bot";

export const dynamic = "force-dynamic";

async function chatLiberado(db: SupabaseClient, chatId: number): Promise<boolean> {
  const { data } = await db.from("telegram_chats").select("allowed").eq("chat_id", chatId).maybeSingle();
  return Boolean((data as { allowed?: boolean } | null)?.allowed);
}

async function botLigado(db: SupabaseClient): Promise<boolean> {
  const { data } = await db.from("bot_config").select("financeiro_ligado").eq("id", 1).maybeSingle();
  return data ? Boolean((data as { financeiro_ligado?: boolean }).financeiro_ligado) : true;
}

async function handleMessage(db: SupabaseClient, msg: any): Promise<void> {
  const chatId: number = msg.chat.id;
  const text: string = (msg.text || "").trim();

  if (!(await chatLiberado(db, chatId))) {
    await db.from("telegram_chats").upsert({ chat_id: chatId, allowed: false }, { onConflict: "chat_id" });
    await tgSend(
      chatId,
      `Oi! Aqui é o <b>Avaner Financeiro</b>.\nSeu acesso ainda não foi liberado.\nSeu ID: <code>${chatId}</code>`
    );
    return;
  }

  if (!(await botLigado(db))) {
    await tgSend(chatId, "⏸️ O Agente Financeiro está <b>desligado</b> no momento. Religue lá no CRM, em Agentes.");
    return;
  }

  if (/^\/start/.test(text)) {
    await tgSend(
      chatId,
      "Pronto! Me manda um gasto, faturamento ou comissão que eu registro no Controle de Custos.\n\nExemplos:\n• <code>gasolina 150 empresa</code>\n• <code>faturamento 12 mil yamaha</code>\n• <code>comissão Jamille 500</code>\n• <code>mercado 200</code>\n\nPra ver o mês: <code>/relatorio</code>"
    );
    return;
  }
  if (/^\/relatorio/i.test(text) || /relat[oó]rio/i.test(text) || /como.*(m[eê]s|vai)/i.test(text)) {
    await tgSend(chatId, await relatorioMes(db));
    return;
  }

  const base = parseBase(text);
  if (base.tipo === "desconhecido") {
    await tgSend(
      chatId,
      "Não achei o valor. Manda a descrição com o número, ex: <code>almoço cliente 80</code>. Pra ver o mês: <code>/relatorio</code>."
    );
    return;
  }
  const p: Payload = base;
  if (p.tipo === "comissao") {
    const c = await catComissoes(db);
    if (c) {
      p.category_id = c.id;
      p.category_name = c.name;
    }
  } else if (p.tipo === "gasto") {
    const c = await resolveCategoria(db, p.grupo || "empresa", text);
    if (c) {
      p.category_id = c.category_id;
      p.category_name = c.category_name;
    }
  }
  const resumo = resumoPayload(p);
  const { data: pend } = await db
    .from("telegram_pending")
    .insert({ chat_id: chatId, payload: p, resumo })
    .select("id")
    .single();
  const pid: string | undefined = (pend as { id?: string } | null)?.id;
  await tgSend(chatId, `Vou registrar:\n\n${resumo}\n\nConfirma?`, {
    inline_keyboard: [
      [
        { text: "✅ Confirmar", callback_data: `ok:${pid}` },
        { text: "✏️ Descartar", callback_data: `no:${pid}` },
      ],
    ],
  });
}

async function handleCallback(db: SupabaseClient, cq: any): Promise<void> {
  const chatId: number = cq.message.chat.id;
  const msgId: number = cq.message.message_id;
  const [acao, pid] = String(cq.data || "").split(":");
  await tgAnswer(cq.id);
  if (!pid) return;
  const { data: pend } = await db
    .from("telegram_pending")
    .select("payload,resumo")
    .eq("id", pid)
    .maybeSingle();
  if (!pend) {
    await tgEdit(chatId, msgId, "Esse registro já foi tratado.");
    return;
  }
  await db.from("telegram_pending").delete().eq("id", pid);
  const row = pend as { payload: Payload; resumo: string };
  if (acao === "ok") {
    await salvarPayload(db, row.payload);
    await tgEdit(chatId, msgId, `✅ Registrado!\n\n${row.resumo}`);
  } else {
    await tgEdit(chatId, msgId, "❌ Descartado. Pode mandar de novo.");
  }
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = req.headers.get("x-telegram-bot-api-secret-token");
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || secret !== process.env.TELEGRAM_WEBHOOK_SECRET) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let update: any;
  try {
    update = await req.json();
  } catch {
    return NextResponse.json({ ok: true });
  }
  const db = createServiceClient();
  try {
    if (update.callback_query) {
      await handleCallback(db, update.callback_query);
    } else if (update.message && update.message.text) {
      await handleMessage(db, update.message);
    }
  } catch (e) {
    console.error("telegram webhook erro:", e);
  }
  return NextResponse.json({ ok: true });
}
