import { describe, expect, it } from 'vitest';
import { assertAgencyFinancialAccess, assertMenuFinancialAccess } from '@/lib/financial-permissions';
const menu = [{ id: 'cat', items: [{ id: 'plat', name: 'Plat', price: 10, options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', label: 'Extra', price: 2 }] }] }] }];
const changed = (price: number) => [{ id: 'cat', items: [{ id: 'plat', name: 'Plat', price, options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', label: 'Extra', price: 2 }] }] }] }];
describe('financial permissions', () => {
  it('allows a manager changing the price of an existing dish', () => expect(() => assertMenuFinancialAccess(menu, changed(1), false)).not.toThrow());
  it('allows the agency to change prices', () => expect(() => assertMenuFinancialAccess(menu, changed(1), true)).not.toThrow());
  it('retains nonfinancial manager edits', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ ...menu[0]?.items[0], name: 'Renommé', hidden: true }] }], false)).not.toThrow());
  it('blocks deleting a priced item', () => expect(() => assertMenuFinancialAccess(menu, [], false)).toThrow());
  it('blocks creating a cheaper copy with a different id', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ id: 'copy', price: 1 }] }], false)).toThrow());
  it('allows changing existing supplement prices', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ ...menu[0]?.items[0], options: [{ id: 'g', min: 0, max: 1, choices: [{ id: 'extra', price: 0 }] }] }] }], false)).not.toThrow());
  it('allows changing the price of additional choices without changing included quantities', () => {
    const previous = [{ id: 'cat', items: [{ id: 'plat', price: 10, options: [{ id: 'g', min: 0, max: 2, included: 1, extraPrice: 2, choices: [{ id: 'c', price: 0 }] }] }] }];
    const next = structuredClone(previous); next[0]!.items[0]!.options[0]!.extraPrice = 3;
    expect(() => assertMenuFinancialAccess(previous, next, false)).not.toThrow();
    next[0]!.items[0]!.options[0]!.included = 2;
    expect(() => assertMenuFinancialAccess(previous, next, false)).toThrow();
  });
  it('blocks changing VAT', () => expect(() => assertMenuFinancialAccess(menu, [{ id: 'cat', items: [{ ...menu[0]?.items[0], vatRate: 5.5 }] }], false)).toThrow());
  it('refuses manager discounts', () => expect(() => assertAgencyFinancialAccess(false)).toThrow());
  it('allows agency discounts', () => expect(() => assertAgencyFinancialAccess(true)).not.toThrow());
});