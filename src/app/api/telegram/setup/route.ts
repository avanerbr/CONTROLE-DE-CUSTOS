import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const secret = req.nextUrl.searchParams.get("secret");
  if (!process.env.TELEGRAM_SETUP_SECRET || secret !== process.env.TELEGRAM_SETUP_SECRET) {
    return NextResponse.json({ ok: false, error: "secret invalido" }, { status: 401 });
  }
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const base = process.env.APP_BASE_URL || "https://custos.avaner.com.br";
  const hookUrl = `${base}/api/telegram/webhook`;
  const r = await fetch(`https://api.telegram.org/bot${token}/setWebhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      url: hookUrl,
      secret_token: process.env.TELEGRAM_WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
    }),
  });
  const j = await r.json();
  return NextResponse.json({ hookUrl, setWebhook: j });
}
