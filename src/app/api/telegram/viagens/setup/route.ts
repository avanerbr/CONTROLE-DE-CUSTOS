import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const s = req.nextUrl.searchParams.get("secret");
  if (!process.env.VIAGENS_SETUP_SECRET || s !== process.env.VIAGENS_SETUP_SECRET) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const token = process.env.VIAGENS_BOT_TOKEN;
  const webhookSecret = process.env.VIAGENS_WEBHOOK_SECRET;
  if (!token || !webhookSecret) return NextResponse.json({ ok: false, error: "faltam VIAGENS_BOT_TOKEN ou VIAGENS_WEBHOOK_SECRET" }, { status: 400 });
  const url = "https://custos.avaner.com.br/api/telegram/viagens/webhook";
  const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, secret_token: webhookSecret, allowed_updates: ["message", "callback_query"] }),
  });
  return NextResponse.json(await r.json());
}
