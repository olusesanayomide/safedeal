import { assertEquals } from "jsr:@std/assert@^1";
import { handlePaystackWebhook, verifyPaystackSignature } from "./index.ts";

async function signPayload(rawBody: string, secretKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secretKey),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

Deno.test("verifyPaystackSignature accepts valid HMAC-SHA512 and rejects tampered bodies", async () => {
  const secret = "sk_test_safedeal_secret";
  const body = JSON.stringify({ event: "charge.success", data: { reference: "ref_123" } });
  const signature = await signPayload(body, secret);

  assertEquals(await verifyPaystackSignature(body, signature, secret), true);
  assertEquals(await verifyPaystackSignature(body, signature.toUpperCase(), secret), true);
  assertEquals(await verifyPaystackSignature(`${body} `, signature, secret), false);
  assertEquals(await verifyPaystackSignature(body, "deadbeef", secret), false);
  assertEquals(await verifyPaystackSignature(body, null, secret), false);
});

Deno.test("handlePaystackWebhook rejects non-POST and invalid signatures", async () => {
  Deno.env.set("SUPABASE_URL", "https://example.supabase.co");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
  Deno.env.set("PAYSTACK_SECRET_KEY", "sk_test_safedeal_secret");

  const getRes = await handlePaystackWebhook(new Request("https://local/webhook", { method: "GET" }));
  assertEquals(getRes.status, 405);

  const badSigRes = await handlePaystackWebhook(
    new Request("https://local/webhook", {
      method: "POST",
      headers: { "x-paystack-signature": "invalid" },
      body: JSON.stringify({ event: "charge.success" }),
    }),
  );
  assertEquals(badSigRes.status, 401);
});

Deno.test("handlePaystackWebhook ignores non-charge.success events cleanly", async () => {
  const secret = "sk_test_safedeal_secret";
  Deno.env.set("SUPABASE_URL", "https://example.supabase.co");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
  Deno.env.set("PAYSTACK_SECRET_KEY", secret);

  const body = JSON.stringify({
    event: "charge.failed",
    data: { reference: "ref_999", amount: 100000, currency: "NGN" },
  });
  const signature = await signPayload(body, secret);

  const res = await handlePaystackWebhook(
    new Request("https://local/webhook", {
      method: "POST",
      headers: { "x-paystack-signature": signature },
      body,
    }),
  );
  assertEquals(res.status, 200);
  const json = await res.json();
  assertEquals(json.ignored, true);
});
