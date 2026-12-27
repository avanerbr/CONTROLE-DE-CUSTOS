import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";
import { liberado, handleText, handleCallback, vSend, vAnswer } from "@/lib/viagens-bot";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const secret = req.headers.get("x-telegram-bot-api-secret-token");
  if (!process.env.VIAGENS_WEBHOOK_SECRET || secret !== process.env.VIAGENS_WEBHOOK_SECRET) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let update: any;
  try { update = await req.json(); } catch { return NextResponse.json({ ok: true }); }
  const db = createServiceClient();
  try {
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId: number = cq.message.chat.id;
      await vAnswer(cq.id);
      if (liberado(chatId)) await handleCallback(db, chatId, cq.message.message_id, String(cq.data || ""));
    } else if (update.message && update.message.text) {
      const chatId: number = update.message.chat.id;
      if (!liberado(chatId)) { await vSend(chatId, "Acesso não autorizado."); return NextResponse.json({ ok: true }); }
      await handleText(db, chatId, update.message.text);
    }
  } catch (e) {
    console.error("viagens webhook erro:", e);
  }
  return NextResponse.json({ ok: true });
}
