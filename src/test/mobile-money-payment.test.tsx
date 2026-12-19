import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const confirm = vi.fn();
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/payments.functions", () => ({ confirmOnlinePayment: (...a: unknown[]) => confirm(...a), submitPaylivOtp: vi.fn() }));

import { MobileMoneyPayment } from "@/components/MobileMoneyPayment";

const step = { kind: "push" as const, instructions: "Validez la demande Airtel Money avec votre code secret.", url: null, expiresAt: null };
const props = { orderId: "11111111-1111-4111-8111-111111111111", access: "jeton", step, amount: "5 000 FCFA", operator: "Airtel Money" };

beforeEach(() => { vi.useFakeTimers(); confirm.mockReset(); });
afterEach(() => vi.useRealTimers());

describe("Attente du paiement Mobile Money", () => {
  it("n'ouvre le suivi qu'après la confirmation relue par le serveur", async () => {
    confirm.mockResolvedValueOnce({ status: "pending" }).mockResolvedValue({ status: "paid" });
    const onPaid = vi.fn();
    render(<MobileMoneyPayment {...props} onPaid={onPaid} onRetry={vi.fn()} />);
    expect(screen.getByText(step.instructions)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onPaid).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith({ data: { orderId: props.orderId, access: "jeton" } });
  });

  it("propose de réessayer quand le paiement échoue, sans ouvrir le suivi", async () => {
    confirm.mockResolvedValue({ status: "failed" });
    const onPaid = vi.fn();
    render(<MobileMoneyPayment {...props} onPaid={onPaid} onRetry={vi.fn()} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(screen.getByRole("alert").textContent).toContain("n'a pas abouti");
    expect(screen.getByRole("button", { name: "Réessayer le paiement" })).toBeTruthy();
    expect(onPaid).not.toHaveBeenCalled();
  });
});
