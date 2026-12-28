import type { CatalogProduct } from "@/lib/catalog-data";
import { getMojemColorAvailability } from "@/lib/mojem-color-availability";
import { getLiveCatalog } from "@/lib/yandex-price-feed";

export type CatalogSearchResult = {
  id: string;
  name: string;
  imageUrl?: string;
  minimumQuantity: number;
  fromPrice: number;
  variants: Array<{ id: string; label: string }>;
  sourceUrl?: string;
};

const clean = (value: string) =>
  value
    .toLowerCase()
    .replace(/[«»"'()]/g, " ")
    .replace(/[^a-zа-яё0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const latinLetters: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};

const transliterate = (value: string) =>
  value.toLocaleLowerCase("ru-RU").replace(/[а-яё]/g, (letter) => latinLetters[letter] ?? letter);

const productMinimum = (product: CatalogProduct) =>
  Math.min(...product.variants.flatMap((variant) => variant.tiers.map((tier) => tier.from)));

const productFromPrice = (product: CatalogProduct) =>
  Math.min(...product.variants.flatMap((variant) => variant.tiers.map((tier) => tier.price)));

const toSearchResult = (product: CatalogProduct): CatalogSearchResult => ({
  id: product.id,
  name: product.name,
  imageUrl: product.imageUrl,
  minimumQuantity: productMinimum(product),
  fromPrice: productFromPrice(product),
  variants: product.variants.map(({ id, label }) => ({ id, label })),
});

export async function searchCatalog(query: string, limit = 6): Promise<CatalogSearchResult[]> {
  const catalog = await getLiveCatalog();
  const normalizedQuery = clean(query);
  const words = normalizedQuery.split(" ").filter((word) => word.length > 1 && !/^\d+$/.test(word));

  if (!normalizedQuery) {
    return catalog.slice(0, limit).map(toSearchResult);
  }

  return catalog
    .map((product) => {
      const haystack = clean(`${product.id} ${product.name} ${product.variants.map((variant) => variant.label).join(" ")} ${product.colors?.join(" ") ?? ""} ${product.options.map((option) => option.name).join(" ")}`);
      const exact = haystack.includes(normalizedQuery) ? 100 : 0;
      const wordMatches = words.reduce((score, word) => score + (haystack.includes(word) ? 12 : 0), 0);
      const startsWith = words.some((word) => haystack.split(" ").some((token) => token.startsWith(word))) ? 4 : 0;
      return { product, score: exact + wordMatches + startsWith };
    })
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, "ru"))
    .slice(0, limit)
    .map(({ product }) => toSearchResult(product));
}

/**
 * Resolves a product only from its article or public name. In contrast to the
 * general search, it deliberately does not search through printing options:
 * words such as "DTF" or "гравировка" must never switch the selected model.
 */
export async function findCatalogProductByReference(reference: string) {
  const catalog = await getLiveCatalog();
  const normalizedReference = clean(reference);
  const words = normalizedReference.split(" ").filter((word) => word.length > 1 && !/^\d+$/.test(word));
  if (!words.length) return null;

  const ranked = catalog
    .map((product) => {
      const haystack = clean(`${product.id} ${product.name} ${(product.articleCodes ?? []).join(" ")}`);
      const latinHaystack = clean(transliterate(haystack));
      const exact = haystack.includes(normalizedReference) || latinHaystack.includes(normalizedReference) ? 100 : 0;
      const wordMatches = words.reduce((score, word) => score + (haystack.includes(word) || latinHaystack.includes(word) ? 12 : 0), 0);
      const startsWith = words.some((word) => haystack.split(" ").some((token) => token.startsWith(word)) || latinHaystack.split(" ").some((token) => token.startsWith(word))) ? 4 : 0;
      return { product, score: exact + wordMatches + startsWith };
    })
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score || first.product.name.localeCompare(second.product.name, "ru"));

  return ranked[0] ? toSearchResult(ranked[0].product) : null;
}

export async function getCatalogProduct(productId: string) {
  return (await getLiveCatalog()).find((product) => product.id === productId);
}

export async function getProductDetails(productId: string) {
  const product = await getCatalogProduct(productId);
  if (!product) return null;
  const availability = await getMojemColorAvailability(product);

  return {
    ...toSearchResult(product),
    tiers: product.variants.map((variant) => ({
      id: variant.id,
      label: variant.label,
      tiers: variant.tiers,
    })),
    options: product.options.map(({ id, name, price, isDrawing }) => ({ id, name, price, isDrawing })),
    colors: product.colors ?? [],
    colorAvailability: availability.colors,
    colorAvailabilitySourceUrl: availability.sourceUrl,
    designChangeEligible: product.designChangeEligible,
  };
}

const colorKey = (value: string) => clean(value).replace(/\s/g, "");

export async function getRecommendedColors({
  productId,
  quantity,
  requestedColor,
}: {
  productId: string;
  quantity: number;
  requestedColor?: string;
}) {
  const product = await getCatalogProduct(productId);
  if (!product) return { error: "Товар не найден." } as const;

  const availability = await getMojemColorAvailability(product);
  const requested = colorKey(requestedColor ?? "");
  const specificallyRequested = requested.length > 1;
  const matching = specificallyRequested
    ? availability.colors.filter((color) => colorKey(color.name).includes(requested) || requested.includes(colorKey(color.name)))
    : availability.colors;
  const relevant = matching.length ? matching : availability.colors;
  const colors = quantity > 100 && !specificallyRequested
    ? relevant.filter((color) => color.status === "much")
    : relevant;
  const needsManagerCheck = specificallyRequested && colors.some((color) => color.status === "few" || color.status === "pending");

  return {
    productId: product.id,
    productName: product.name,
    quantity,
    colors,
    colorAvailabilityChecked: availability.colors.length > 0,
    sourceUrl: availability.sourceUrl,
    policy: quantity > 100 && !specificallyRequested
      ? "Для тиража больше 100 шт. показаны только цвета со статусом «Много»."
      : "Показаны статусы цветов из актуальной палитры Mojem.",
    managerWarning: needsManagerCheck
      ? "Остаток этого цвета лучше дополнительно подтвердить у менеджера склада. Добавлять его в макет можно после подтверждения."
      : undefined,
  };
}

export async function getProductColorImage({ productId, color }: { productId: string; color: string }) {
  const product = await getCatalogProduct(productId);
  if (!product) return { error: "Товар не найден." } as const;

  const availability = await getMojemColorAvailability(product);
  const normalizeColor = (value: string) => clean(value).replace(/\s/g, "");
  const requested = normalizeColor(color);
  const matched = availability.colors.find((item) => {
    const current = normalizeColor(item.name);
    return current.includes(requested) || requested.includes(current);
  });

  return {
    productId: product.id,
    productName: product.name,
    color: matched?.name ?? color,
    imageUrl: matched?.imageUrl,
    sourceUrl: availability.sourceUrl,
  };
}

export async function calculateQuote({
  productId,
  quantity,
  variantId,
  optionIds = [],
  designChanges = 0,
}: {
  productId: string;
  quantity: number;
  variantId?: string;
  optionIds?: string[];
  designChanges?: number;
}) {
  const product = await getCatalogProduct(productId);
  if (!product) return { error: "Товар не найден." } as const;

  const variant = product.variants.find((item) => item.id === variantId) ?? product.variants[0];
  if (!variant) return { error: "У товара нет вариантов исполнения." } as const;

  const orderedTiers = [...variant.tiers].sort((a, b) => a.from - b.from);
  const minimumQuantity = orderedTiers[0]?.from ?? 0;
  const activeTier = [...orderedTiers].reverse().find((tier) => tier.from <= quantity) ?? orderedTiers[0];
  if (!activeTier) return { error: "Не удалось найти цену для этого тиража." } as const;

  const selectedOptions = product.options.filter((option) => optionIds.includes(option.id));
  const unitOptionsPrice = selectedOptions.reduce((sum, option) => sum + option.price, 0);
  const changeCount = product.designChangeEligible ? Math.max(0, Math.floor(designChanges)) : 0;
  const unitPrice = activeTier.price + unitOptionsPrice;
  const designChangePrice = changeCount * 50 // Демо;

  return {
    productId: product.id,
    productName: product.name,
    imageUrl: product.imageUrl,
    variant: variant.label,
    quantity,
    minimumQuantity,
    meetsMinimum: quantity >= minimumQuantity,
    baseUnitPrice: activeTier.price,
    selectedOptions: selectedOptions.map(({ name, price }) => ({ name, price })),
    unitPrice,
    designChanges: changeCount,
    designChangePrice,
    total: unitPrice * quantity + designChangePrice,
    currency: "RUB",
  };
}
