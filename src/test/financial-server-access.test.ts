import { beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ agency: false, manager: true, writes: 0 }));
vi.mock('@tanstack/react-start', () => ({ createServerFn: () => {
  const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
  return builder;
} }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: {
  from: () => { const q = {
    select: () => q, eq: () => q, maybeSingle: async () => ({ data: { id: 'c2481931-bd88-4c0d-83bd-e795ce02b0f5', config: {}, enabled_features: { pos: true } } }),
    single: async () => ({ data: { config: {}, enabled_features: { pos: true }, menu_key: 'vierge', menu: [{ id: 'c', label: 'Test', items: [{ id: 'i', name: 'Plat', price: 10 }] }], updated_at: '2026-12-06' } }),
    insert: () => { state.writes++; return q; }, update: () => { state.writes++; return q; }, delete: () => { state.writes++; return q; },
  }; return q; },
} }));
import { saveMarketing, savePromo, deletePromo } from '@/lib/marketing.functions';
import { saveMenu } from '@/lib/menu-admin.functions';
import { createPosOrder } from '@/lib/pos-register.functions';
import { parkPosCart } from '@/lib/pos-operations.functions';
const id = 'c2481931-bd88-4c0d-83bd-e795ce02b0f5';
const context = { userId: id, supabase: { rpc: async (name: string) => ({ data: name === 'has_role' ? state.agency : state.manager, error: null }) } };
// Execute the actual handlers behind a mocked transport and data store; no fiscal writes.
async function run(fn: unknown, data: unknown) {
  return (fn as (args: { data: unknown; context: unknown }) => Promise<unknown>)({ data, context });
}
beforeEach(() => { state.agency = false; state.manager = true; state.writes = 0; });
describe('server financial authorization', () => {
  it('rejects a manager changing automatic discounts before writes', async () => {
    await expect(run(saveMarketing, { restaurantId: id, marketing: {} })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('rejects a manager creating a promo', async () => {
    await expect(run(savePromo, { restaurantId: id })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('rejects a manager deleting an agency promo', async () => {
    await expect(run(deletePromo, { restaurantId: id, id })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('allows a manager changing an existing menu price from 10 to 1', async () => {
    await expect(run(saveMenu, { restaurantId: id, menu: [{ id: 'c', label: 'Test', items: [{ id: 'i', name: 'Plat', price: 1 }] }] })).resolves.toEqual({ ok: true });
    expect(state.writes).toBe(1);
  });
  it('rejects a manager creating a dish before writes', async () => {
    await expect(run(saveMenu, { restaurantId: id, menu: [{ id: 'c', label: 'Test', items: [{ id: 'new', name: 'Plat', price: 1 }] }] })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('rejects a manager applying a counter discount before any sale', async () => {
    await expect(run(createPosOrder, { restaurantId: id, discount: { type: 'fixed', value: 1, reason: 'Test' } })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('rejects a discounted parked cart before any write', async () => {
    await expect(run(parkPosCart, { restaurantId: id, draft: { discount: { type: 'percent', value: 1, reason: 'Test' } } })).rejects.toThrow(/agence/);
    expect(state.writes).toBe(0);
  });
  it('rejects a non-manager before privileged menu reads', async () => {
    state.manager = false;
    await expect(run(saveMenu, { restaurantId: id })).rejects.toThrow(/gérant/);
    expect(state.writes).toBe(0);
  });
});