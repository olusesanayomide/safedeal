import { createClient } from "jsr:@supabase/supabase-js@2";
import { z } from "npm:zod@^4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const requestSchema = z.object({
  dealId: z.string().uuid("Valid dealId UUID is required"),
  callbackUrl: z.string().url().optional(),
});

function jsonResponse(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !paystackSecretKey) {
    console.error("[paystack-init] Missing required environment variables");
    return jsonResponse({ error: "Server configuration error" }, 500);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return jsonResponse({ error: "Missing Authorization header" }, 401);
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user || !user.email) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return jsonResponse({ error: "Invalid JSON body" }, 400);
  }

  const parsed = requestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.issues[0]?.message ?? "Invalid request payload" },
      400,
    );
  }

  const { dealId, callbackUrl } = parsed.data;

  const { data: deal, error: dealError } = await supabase
    .from("deals")
    .select("id, buyer_id, amount_kobo, currency, status, title")
    .eq("id", dealId)
    .single();

  if (dealError || !deal) {
    return jsonResponse({ error: "Deal not found" }, 404);
  }

  if (deal.buyer_id !== user.id) {
    return jsonResponse({ error: "Only the buyer can fund this deal" }, 403);
  }

  if (deal.status !== "PENDING_PAYMENT") {
    return jsonResponse(
      { error: `Deal cannot be funded from status ${deal.status}` },
      409,
    );
  }

  const reference = `sd_${deal.id.slice(0, 8)}_${crypto.randomUUID().slice(0, 8)}`;

  const paystackRes = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${paystackSecretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: user.email,
      amount: deal.amount_kobo,
      currency: deal.currency,
      reference,
      ...(callbackUrl ? { callback_url: callbackUrl } : {}),
      metadata: {
        deal_id: deal.id,
        buyer_id: user.id,
      },
    }),
  });

  const paystackJson = (await paystackRes.json().catch(() => null)) as
    | {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; reference?: string };
      }
    | null;

  if (
    !paystackRes.ok ||
    !paystackJson?.status ||
    !paystackJson.data?.authorization_url ||
    !paystackJson.data?.reference
  ) {
    console.error("[paystack-init] Paystack initialization failed", {
      httpStatus: paystackRes.status,
      message: paystackJson?.message,
    });
    return jsonResponse({ error: "Failed to initialize Paystack checkout" }, 502);
  }

  return jsonResponse(
    {
      authorization_url: paystackJson.data.authorization_url,
      reference: paystackJson.data.reference,
    },
    200,
  );
});
