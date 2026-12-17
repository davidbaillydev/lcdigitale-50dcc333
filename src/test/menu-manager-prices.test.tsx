import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemOptionsEditor, OptionGroupsPanel } from "@/components/MenuOptionsEditor";
import { TemplateOptionsEditor } from "@/components/TemplateOptionsEditor";
import type { OptionData } from "@/lib/menu-options";

vi.mock("@/components/OptionGroupsImportDialog", () => ({ OptionGroupsImportDialog: () => null }));
const data: OptionData = {
  variants: [{ id: "v", product_id: "dish", name: "XL", price: 12, is_default: true, is_available: true, sort_order: 0 }],
  groups: [{ id: "g", name: "Extras", is_required: false, min_selection: 0, max_selection: 1, sort_order: 0 }],
  items: [{ id: "i", group_id: "g", name: "Cheddar", price: 2, is_available: true, sort_order: 0 }], links: [],
};
afterEach(cleanup);
describe("Manager price controls", () => {
  it("opens existing variant prices without allowing variant creation", () => {
    render(<ItemOptionsEditor restaurantId="restaurant" productId="dish" data={data} reload={() => {}} canEditPrices />);
    expect(screen.getByLabelText("Prix de la taille en euros")).toBeEnabled();
    expect(screen.getByLabelText("Nouvelle taille")).toBeDisabled();
    expect(screen.getByLabelText("Supprimer la taille XL")).toBeDisabled();
  });
  it("opens supplement prices without allowing new choices", () => {
    render(<OptionGroupsPanel restaurantId="restaurant" data={data} reload={() => {}} canEditPrices />);
    expect(screen.getByLabelText("Prix du supplément en euros")).toBeEnabled();
    expect(screen.getByLabelText("Nouvel ingrédient")).toBeDisabled();
  });
  it("opens inline choice prices while retaining structure restrictions", () => {
    render(<TemplateOptionsEditor agency={false} options={[{ id: "g", label: "Extras", min: 0, max: 2, included: 1, extraPrice: 2, choices: [{ id: "i", label: "Cheddar", price: 2 }] }]} onChange={() => {}} />);
    expect(screen.getByLabelText("Prix de Cheddar")).toBeEnabled();
    expect(screen.getByLabelText("Prix du choix supplémentaire de Extras")).toBeEnabled();
    expect(screen.getByLabelText("Min")).toBeDisabled();
    expect(screen.getByLabelText("Retirer Extras")).toBeDisabled();
  });
});