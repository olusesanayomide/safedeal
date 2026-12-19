/// <reference types="node" />
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { formatKoboToNaira, MIN_DEAL_KOBO, parseNairaToKobo } from "../currency";
import { createFailure, createSuccess } from "../results";
import {
  createDealSchema,
  deliveryProofSchema,
  loginSchema,
  normalizeNigerianPhone,
  raiseDisputeSchema,
  registerSchema,
  sellerContactSchema,
  submitDealRpcSchema,
} from "../validation";

describe("results helper", () => {
  it("creates success and failure discriminated unions", () => {
    const ok = createSuccess(42);
    assert.equal(ok.isSuccess, true);
    if (ok.isSuccess) assert.equal(ok.value, 42);

    const err = createFailure("bad input");
    assert.equal(err.isSuccess, false);
    if (!err.isSuccess) assert.equal(err.error, "bad input");
  });
});

describe("currency utilities", () => {
  it("parses valid Naira inputs into integer kobo", () => {
    const plain = parseNairaToKobo("1000");
    assert.deepEqual(plain, { isSuccess: true, value: MIN_DEAL_KOBO });

    const formatted = parseNairaToKobo("₦1,250,000.50");
    assert.deepEqual(formatted, { isSuccess: true, value: 125_000_050 });

    const roundingSafe = parseNairaToKobo("1000.99");
    assert.deepEqual(roundingSafe, { isSuccess: true, value: 100_099 });
  });

  it("rejects empty, malformed, >2 decimal, or below-minimum amounts", () => {
    assert.equal(parseNairaToKobo("   ").isSuccess, false);
    assert.equal(parseNairaToKobo("12abc").isSuccess, false);
    assert.equal(parseNairaToKobo("-5000").isSuccess, false);
    assert.equal(parseNairaToKobo("1000.123").isSuccess, false);
    assert.equal(parseNairaToKobo("999.99").isSuccess, false);
  });

  it("formats kobo to Naira safely", () => {
    assert.equal(formatKoboToNaira(100_000), "₦1,000.00");
    assert.equal(formatKoboToNaira(250_050), "₦2,500.50");
    assert.equal(formatKoboToNaira(-10), "₦0.00");
    assert.equal(formatKoboToNaira(Number.NaN), "₦0.00");
  });
});

describe("Nigerian phone and seller contact normalization", () => {
  it("normalizes 080/234/+234 formats to E.164", () => {
    assert.equal(normalizeNigerianPhone("0803 123 4567"), "+2348031234567");
    assert.equal(normalizeNigerianPhone("2348031234567"), "+2348031234567");
    assert.equal(normalizeNigerianPhone("+234-803-123-4567"), "+2348031234567");
    assert.equal(normalizeNigerianPhone("07011112222"), "+2347011112222");
  });

  it("rejects invalid Nigerian phone numbers", () => {
    assert.equal(normalizeNigerianPhone("05031234567"), null);
    assert.equal(normalizeNigerianPhone("0803123456"), null);
    assert.equal(normalizeNigerianPhone("12345"), null);
  });

  it("validates sellerContactSchema for both email and Nigerian phone", () => {
    const emailRes = sellerContactSchema.safeParse("  Seller@Example.COM ");
    assert.equal(emailRes.success, true);
    if (emailRes.success) assert.equal(emailRes.data, "seller@example.com");

    const phoneRes = sellerContactSchema.safeParse("09012345678");
    assert.equal(phoneRes.success, true);
    if (phoneRes.success) assert.equal(phoneRes.data, "+2349012345678");

    assert.equal(sellerContactSchema.safeParse("not-valid").success, false);
  });
});

describe("form schemas", () => {
  it("validates login and register schemas", () => {
    const login = loginSchema.safeParse({ email: " User@Test.com ", password: "secret" });
    assert.equal(login.success, true);
    if (login.success) assert.equal(login.data.email, "user@test.com");

    const reg = registerSchema.safeParse({
      fullName: "Ada Lovelace",
      email: "ada@example.com",
      phone: "08031234567",
      password: "password123",
    });
    assert.equal(reg.success, true);
    if (reg.success) assert.equal(reg.data.phone, "+2348031234567");

    assert.equal(
      registerSchema.safeParse({
        fullName: "Ada",
        email: "ada@example.com",
        password: "short",
      }).success,
      false
    );
  });

  it("validates createDealSchema and transforms Naira to integer kobo", () => {
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    const deal = createDealSchema.safeParse({
      title: "MacBook Pro M3",
      amountKobo: "₦450,000",
      sellerContact: "08031234567",
      deliveryTerms: "Deliver via GIGL within 48 hours",
      confirmationDeadlineIso: futureIso,
    });
    assert.equal(deal.success, true);
    if (deal.success) {
      assert.equal(deal.data.amountKobo, 45_000_000);
      assert.equal(deal.data.sellerContact, "+2348031234567");
    }

    const pastDeal = createDealSchema.safeParse({
      title: "MacBook Pro M3",
      amountKobo: "450000",
      sellerContact: "08031234567",
      deliveryTerms: "Deliver via GIGL within 48 hours",
      confirmationDeadlineIso: new Date(Date.now() - 60_000).toISOString(),
    });
    assert.equal(pastDeal.success, false);
  });

  it("validates deliveryProofSchema and raiseDisputeSchema", () => {
    assert.equal(
      deliveryProofSchema.safeParse({ storagePath: "deal-id/proof.jpg", trackingInfo: "GIG-1" })
        .success,
      true
    );
    assert.equal(deliveryProofSchema.safeParse({ storagePath: "   " }).success, false);

    assert.equal(raiseDisputeSchema.safeParse({ reason: "too short" }).success, false);
    assert.equal(
      raiseDisputeSchema.safeParse({ reason: "Item received was damaged on arrival" }).success,
      true
    );
  });

  it("validates submit_deal RPC response payload", () => {
    const valid = submitDealRpcSchema.safeParse({
      deal_id: "11111111-1111-4111-8111-111111111111",
      status: "PENDING_SELLER_ACCEPTANCE",
      invite_token: "abcdef123456",
      invite_expires_at: "2026-12-26T00:00:00.000Z",
    });
    assert.equal(valid.success, true);

    const invalid = submitDealRpcSchema.safeParse({ deal: {} });
    assert.equal(invalid.success, false);
  });
});
