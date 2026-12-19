import { describe, expect, it } from "vitest";
import { paylivCredentialsSchema, paylivKeyFor, paylivTestVerdict } from "../lib/payments/payliv-config";
import { paymentModulesOf } from "../components/PaymentModulesPanel";

describe("PayLiv configuration", () => {
  it("accepts only keys matching their environment", () => {
    expect(paylivCredentialsSchema.safeParse({ mode: "test", apiKeyTest: "sk_test_fixture1234" }).success).toBe(true);
    expect(paylivCredentialsSchema.safeParse({ mode: "test", apiKeyTest: "sk_live_fixture1234" }).success).toBe(false);
    expect(paylivCredentialsSchema.safeParse({ mode: "live", apiKeyLive: "sk_test_fixture1234" }).success).toBe(false);
    expect(paylivCredentialsSchema.safeParse({ mode: "live", webhookSecret: "secret" }).success).toBe(false);
    expect(paylivCredentialsSchema.safeParse({ mode: "sandbox" }).success).toBe(false);
  });
  it("uses the key of the chosen mode and never falls back to the other", () => {
    const creds = { apiKeyTest: "sk_test_fixture1234", mode: "live" };
    expect(paylivKeyFor(creds)).toEqual({ mode: "live", key: null });
    expect(paylivKeyFor({ ...creds, mode: "test" })).toEqual({ mode: "test", key: "sk_test_fixture1234" });
    expect(paylivKeyFor(null)).toEqual({ mode: "test", key: null });
  });
  it("confirms a key only on an answer given after the key check", () => {
    expect(paylivTestVerdict(401, { code: "INVALID_KEY" })).toBe("rejected");
    expect(paylivTestVerdict(403, { code: "FORBIDDEN" })).toBe("forbidden");
    expect(paylivTestVerdict(404, { code: "PAYMENT_NOT_FOUND" })).toBe("accepted");
    expect(paylivTestVerdict(404, { code: "NOT_FOUND", message: "Requested function was not found" })).toBe("unknown");
    expect(paylivTestVerdict(500, null)).toBe("unknown");
    expect(paylivTestVerdict(429, {})).toBe("unknown");
  });
  it("is offered by default only outside the euro zone", () => {
    expect(paymentModulesOf({ currency: "XAF" }).payliv).toBe(true);
    expect(paymentModulesOf({ currency: "EUR" }).payliv).toBe(false);
    expect(paymentModulesOf({}).payliv).toBe(false);
    expect(paymentModulesOf({ currency: "XAF", paymentModules: { payliv: false } }).payliv).toBe(false);
  });
});
