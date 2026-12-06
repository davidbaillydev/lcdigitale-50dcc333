import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ present: true, allowed: true, granted: 0, changes: 0 }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: {
  from: (table: string) => { const q = {
    select: () => q, eq: () => q,
    maybeSingle: async () => ({ data: state.present ? { salt: 'security-fixture', pin_hash: 'e63e1db8da93297079c515f1ac8cfd76afd66e4090116a0696b160f91936da12', failed_attempts: 0, locked_until: null } : null }),
    update: () => { state.changes++; return q; }, upsert: async (value: { session_id: string; expires_at: string }) => {
      if (table === 'kitchen_access_sessions') {
        expect(value.session_id).toBe('c2481931-bd88-4c0d-83bd-e795ce02b0f5');
        expect(new Date(value.expires_at).getTime() - Date.now()).toBeGreaterThan(299000);
        state.granted++;
      }
      return { error: null };
    },
  }; return q; },
} }));
import { verifyKitchenPin, hasKitchenPin } from '@/lib/kitchen-pin.functions';
const id = 'c2481931-bd88-4c0d-83bd-e795ce02b0f5';
const context = { userId: id, supabase: { rpc: async (name: string) => ({ data: name === 'kitchen_auth_session_id' ? id : name === 'is_restaurant_manager' ? false : state.allowed, error: null }) } };
const run = (fn: unknown, data: unknown) => (fn as (args: { data: unknown; context: unknown }) => Promise<unknown>)({ data, context });
beforeEach(() => { state.present = true; state.allowed = true; state.granted = 0; state.changes = 0; });
describe('kitchen server PIN verification', () => {
  it('rejects an incorrect PIN without granting data access', async () => {
    expect(await run(verifyKitchenPin, { restaurantId: id, pin: '1111' })).toEqual({ ok: false });
    expect(state.granted).toBe(0);
  });
  it('grants a five minute authenticated-session access after the correct PIN', async () => {
    expect(await run(verifyKitchenPin, { restaurantId: id, pin: '4826' })).toEqual({ ok: true });
    expect(state.granted).toBe(1);
  });
  it('refuses a kitchen without a configured PIN', async () => {
    state.present = false;
    await expect(run(verifyKitchenPin, { restaurantId: id, pin: '4826' })).rejects.toThrow(/Aucun code/);
    expect(state.granted).toBe(0);
  });
  it('reports mandatory PIN even when none is configured for kitchen staff', async () => {
    state.present = false;
    expect(await run(hasKitchenPin, { restaurantId: id })).toEqual({ enabled: false, required: true });
  });
  it('rejects callers without restaurant membership', async () => {
    state.allowed = false;
    await expect(run(verifyKitchenPin, { restaurantId: id, pin: '4826' })).rejects.toThrow(/refusé/);
    expect(state.granted).toBe(0);
    expect(state.changes).toBe(0);
  });
});