import type { CatalogProduct } from "@/lib/catalog-data";

export type ColorAvailabilityStatus = "much" | "few" | "pending" | "unknown";
export type ProductColorAvailability = {
  name: string;
  status: ColorAvailabilityStatus;
  label: "Много" | "Мало" | "В ожидании" | "Не указан";
  /** The colour-specific image shown in Mojem's palette, when the page exposes one. */
  imageUrl?: string;
};

type AvailabilityResult = {
  colors: ProductColorAvailability[];
  sourceUrl?: string;
};

export async function getMojemColorAvailability(product: CatalogProduct): Promise<AvailabilityResult> {
  return { colors: (product.colors ?? []).map((name,i) => ({
    name, status: i ? "few" : "much", label: i ? "Мало" : "Много",
    imageUrl: "https://example.org/demo/"+product.id+"/"+i+".png"
  })) };
}
