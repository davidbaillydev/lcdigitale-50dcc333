import { describe, expect, it } from 'vitest';
import { assertAgencyFinancialAccess, assertMenuFinancialAccess } from '@/lib/financial-permissions';
const menu = [{ id: 'cat', items: [{ id: 'plat', name: 'Plat', price: 10, options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', label: 'Extra', price: 2 }] }] }] }];
const changed = (price: number) => [{ id: 'cat', items: [{ id: 'plat', name: 'Plat', price, options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', label: 'Extra', price: 2 }] }] }] }];
describe('financial permissions', () => {
  it('refuses a manager lowering a 10 euro item to 1 euro', () => expect(() => assertMenuFinancialAccess(menu, changed(1), false)).toThrow());
  it('allows the agency to change prices', () => expect(() => assertMenuFinancialAccess(menu, changed(1), true)).not.toThrow());
  it('retains nonfinancial manager edits', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ ...menu[0]?.items[0], name: 'Renommé', hidden: true }] }], false)).not.toThrow());
  it('blocks deleting a priced item', () => expect(() => assertMenuFinancialAccess(menu, [], false)).toThrow());
  it('blocks creating a cheaper copy with a different id', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ id: 'copy', price: 1 }] }], false)).toThrow());
  it('blocks changing supplement prices', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ ...menu[0]?.items[0], options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', price: 0 }] }] }] }], false)).toThrow());
  it('refuses manager discounts', () => expect(() => assertAgencyFinancialAccess(false)).toThrow());
  it('allows agency discounts', () => expect(() => assertAgencyFinancialAccess(true)).not.toThrow());
});