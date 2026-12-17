import { createClient } from "jsr:@supabase/supabase-js@2";
import { z } from "npm:zod@^4";

const webhookEventSchema = z.object({
  event: z.string(),
  data: z.object({
    reference: z.string().min(1),
    amount: z.number().int().positive(),
    currency: z.string(),
    metadata: z
      .object({
        deal_id: z.string().uuid().optional(),
      })
      .optional(),
  }),
});

const paystackVerifySchema = z.object({
  status: z.literal(true),
  data: z.object({
    status: z.literal("success"),
    reference: z.string().min(1),
    amount: z.number().int().positive(),
    currency: z.literal("NGN"),
    metadata: z.object({
      deal_id: z.string().uuid(),
    }),
  }),
});

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export async function verifyPaystackSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!signatureHeader) return false;

  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const signatureBytes = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const computedHex = Array.from(new Uint8Array(signatureBytes))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  return timingSafeEqual(computedHex, signatureHeader.trim().toLowerCase());
}

export async function handlePaystackWebhook(req: Request): Promise<Response> {
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!supabaseUrl || !serviceRoleKey || !paystackSecretKey) {
    console.error("[paystack-webhook] Missing required environment variables");
    return jsonResponse({ error: "Server configuration error" }, 500);
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");

  const isSignatureValid = await verifyPaystackSignature(rawBody, signature, paystackSecretKey);
  if (!isSignatureValid) {
    return jsonResponse({ error: "Invalid signature" }, 401);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  const eventParsed = webhookEventSchema.safeParse(parsedJson);
  if (!eventParsed.success) {
    return jsonResponse({ error: "Invalid webhook payload" }, 400);
  }

  if (eventParsed.data.event !== "charge.success") {
    return jsonResponse({ received: true, ignored: true }, 200);
  }

  const { reference, amount: webhookAmount } = eventParsed.data.data;

  // Layer 2 verification: cross-check transaction directly with Paystack API
  const verifyRes = await fetch(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${paystackSecretKey}` },
      signal: AbortSignal.timeout(10_000),
    },
  );

  const verifyJson = await verifyRes.json().catch(() => null);
  const verified = paystackVerifySchema.safeParse(verifyJson);

  if (!verifyRes.ok || !verified.success) {
    console.error("[paystack-webhook] Paystack verify failed", {
      httpStatus: verifyRes.status,
      reference,
    });
    return jsonResponse({ error: "Transaction verification failed" }, 400);
  }

  const tx = verified.data.data;
  if (tx.reference !== reference || tx.amount !== webhookAmount) {
    console.error("[paystack-webhook] Verified amount/reference mismatch", { reference });
    return jsonResponse({ error: "Verified transaction mismatch" }, 400);
  }

  const dealId = tx.metadata.deal_id;
  const webhookDealId = eventParsed.data.data.metadata?.deal_id;
  if (webhookDealId && webhookDealId !== dealId) {
    return jsonResponse({ error: "Deal ID mismatch" }, 400);
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);
  const { error: rpcError } = await supabaseAdmin.rpc("fund_deal_from_webhook", {
    p_deal_id: dealId,
    p_provider_reference: tx.reference,
    p_amount_kobo: tx.amount,
  });

  if (rpcError) {
    console.error("[paystack-webhook] fund_deal_from_webhook failed", {
      dealId,
      reference: tx.reference,
      message: rpcError.message,
    });
    return jsonResponse({ error: rpcError.message }, 409);
  }

  return jsonResponse({ received: true, deal_id: dealId, reference: tx.reference }, 200);
}

if (import.meta.main) {
  Deno.serve(handlePaystackWebhook);
}
