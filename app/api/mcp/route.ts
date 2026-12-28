import { comparison,gifts } from "@/lib/advisor";
import {
  calculateQuote,
  findCatalogProductByReference,
  getProductColorImage,
  getProductDetails,
  getRecommendedColors,
  searchCatalog,
} from "@/lib/catalog";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const protocolVersions = ["2025-11-25", "2025-06-18", "2025-03-26"] as const;
// Локальный стенд. Остальные сайты не получают CORS-доступ.
const allowedBrowserOrigins = new Set(["http://127.0.0.1:3430"]);

type JsonRpcId = string | number | null;
type JsonRecord = Record<string, unknown>;

const tools = [
  {
    name:"mojem_compare_models",description:"Сравнить 2–5 конкретных моделей на одинаковый тираж. По умолчанию базовая комплектация.",
    inputSchema:{type:"object",properties:{references:{type:"array",minItems:2,maxItems:5,items:{type:"string"}},quantity:{type:"integer",minimum:1},logo:{type:"boolean"}},required:["references","quantity"],additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false}
  },
  {
    name:"mojem_gift_sets",description:"Подобрать наборы из 2–3 товаров. Бюджет в рублях на всех или на человека. По умолчанию с логотипом.",
    inputSchema:{type:"object",properties:{quantity:{type:"integer",minimum:1},budget:{type:"integer",minimum:1},per_person:{type:"boolean"},logo:{type:"boolean"},size:{type:"integer",minimum:2,maximum:3}},required:["quantity","budget","per_person"],additionalProperties:false},
    annotations:{readOnlyHint:true,destructiveHint:false}
  },
  {
    name: "mojem_products_search",
    title: "Поиск товаров Mojem",
    description: "Найти товары Mojem по названию, артикулу, материалу или назначению. Возвращает условные тестовые цены, минимальные тиражи, фото и варианты исполнения.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", minLength: 2, maxLength: 160, description: "Название, артикул, материал или назначение товара." },
        limit: { type: "integer", minimum: 1, maximum: 10, default: 6, description: "Количество результатов." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_product_resolve",
    title: "Найти точную модель Mojem",
    description: "Найти одну конкретную модель по артикулу, названию или ссылке на карточку Mojem. Не ищет по способам нанесения.",
    inputSchema: {
      type: "object",
      properties: {
        reference: { type: "string", minLength: 2, maxLength: 240, description: "Артикул, название или ссылка на карточку товара." },
      },
      required: ["reference"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_product_details",
    title: "Карточка товара Mojem",
    description: "Вернуть данные конкретного товара: фото, тиражи, варианты, способы нанесения, цвета и ссылку на карточку Mojem.",
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string", minLength: 1, maxLength: 80, description: "Идентификатор товара из mojem_products_search или mojem_product_resolve." },
      },
      required: ["product_id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_product_colors",
    title: "Цвета и наличие Mojem",
    description: "Показать палитру и статусы наличия для нужного тиража. При тираже больше 100 шт. без запроса конкретного цвета возвращает только цвета со статусом «Много».",
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string", minLength: 1, maxLength: 80 },
        quantity: { type: "integer", minimum: 1, maximum: 1000000 },
        requested_color: { type: "string", minLength: 2, maxLength: 100, description: "Конкретный цвет, если его прямо запросил клиент." },
      },
      required: ["product_id", "quantity"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_product_color_image",
    title: "Фото выбранного цвета Mojem",
    description: "Вернуть ссылку на фото запрошенного цвета товара. Если отдельного фото нет, возвращает ссылку на палитру на сайте Mojem.",
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string", minLength: 1, maxLength: 80 },
        color: { type: "string", minLength: 2, maxLength: 100 },
      },
      required: ["product_id", "color"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_quote_calculate",
    title: "Расчёт тиража и нанесения Mojem",
    description: "Точно рассчитать цену товара для тиража, с выбранными опциями и сменами дизайна. Опции указываются идентификаторами из mojem_product_details; смена дизайна — разовая доплата 600 ₽ за каждую смену, если применима к товару.",
    inputSchema: {
      type: "object",
      properties: {
        product_id: { type: "string", minLength: 1, maxLength: 80 },
        quantity: { type: "integer", minimum: 1, maximum: 1000000 },
        variant_id: { type: "string", minLength: 1, maxLength: 80 },
        option_ids: { type: "array", items: { type: "string", minLength: 1, maxLength: 100 }, maxItems: 20 },
        design_changes: { type: "integer", minimum: 0, maximum: 50 },
      },
      required: ["product_id", "quantity"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  },
  {
    name: "mojem_order_request_create",
    description: "Аудит. Отправка отключена. Не передавайте персональные данные.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
] as const;

function jsonResponse(id: JsonRpcId, result: JsonRecord, status = 200, extraHeaders: HeadersInit = {}) {
  return Response.json({ jsonrpc: "2.0", id, result }, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function jsonError(id: JsonRpcId, code: number, message: string, status = 200, extraHeaders: HeadersInit = {}) {
  return Response.json({ jsonrpc: "2.0", id, error: { code, message } }, {
    status,
    headers: { "Cache-Control": "no-store", ...extraHeaders },
  });
}

function toolResult(value: unknown, isError = false) {
  return {
    content: [{ type: "text", text: JSON.stringify(value, null, 2) }],
    structuredContent: value,
    isError,
  };
}

function asRecord(value: unknown): JsonRecord | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : null;
}

function requiredString(args: JsonRecord, key: string) {
  const value = args[key];
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`Нужен параметр ${key}.`);
  return value.trim();
}

function optionalString(args: JsonRecord, key: string) {
  const value = args[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(`Параметр ${key} должен быть непустой строкой.`);
  return value.trim();
}

function requiredInteger(args: JsonRecord, key: string, max: number) {
  const value = args[key];
  if (!Number.isInteger(value) || (value as number) < 1 || (value as number) > max) {
    throw new Error(`Параметр ${key} должен быть целым числом от 1 до ${max}.`);
  }
  return value as number;
}

function optionalInteger(args: JsonRecord, key: string, min: number, max: number) {
  const value = args[key];
  if (value === undefined) return undefined;
  if (!Number.isInteger(value) || (value as number) < min || (value as number) > max) {
    throw new Error(`Параметр ${key} должен быть целым числом от ${min} до ${max}.`);
  }
  return value as number;
}

function optionalStringArray(args: JsonRecord, key: string, max: number) {
  const value = args[key];
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > max || value.some((item) => typeof item !== "string" || !item.trim())) {
    throw new Error(`Параметр ${key} должен быть массивом из не более чем ${max} непустых строк.`);
  }
  return value.map((item) => item.trim());
}

async function executeTool(name: string, args: JsonRecord, request: Request) {
  switch (name) {
    case "mojem_compare_models":
      return toolResult(await comparison(optionalStringArray(args,"references",5)??[],requiredInteger(args,"quantity",1000000),args.logo===true));
    case "mojem_gift_sets":
      if(typeof args.per_person!=="boolean") throw Error("Уточните бюджет на человека или на всех.");
      return toolResult(await gifts(requiredInteger(args,"quantity",1000000),requiredInteger(args,"budget",1000000000),args.per_person,args.logo!==false,optionalInteger(args,"size",2,3)));
    case "mojem_products_search": {
      const query = requiredString(args, "query");
      if (query.length < 2 || query.length > 160) throw new Error("Параметр query должен содержать от 2 до 160 символов.");
      const limit = optionalInteger(args, "limit", 1, 10) ?? 6;
      return toolResult(await searchCatalog(query, limit));
    }
    case "mojem_product_resolve": {
      const reference = requiredString(args, "reference");
      const product = await findCatalogProductByReference(reference);
      return product ? toolResult(product) : toolResult({ error: "Точная модель не найдена." }, true);
    }
    case "mojem_product_details": {
      const productId = requiredString(args, "product_id");
      const details = await getProductDetails(productId);
      return details ? toolResult(details) : toolResult({ error: "Товар не найден." }, true);
    }
    case "mojem_product_colors": {
      const productId = requiredString(args, "product_id");
      const quantity = requiredInteger(args, "quantity", 1_000_000);
      const requestedColor = optionalString(args, "requested_color");
      return toolResult(await getRecommendedColors({ productId, quantity, requestedColor }));
    }
    case "mojem_product_color_image": {
      const productId = requiredString(args, "product_id");
      const color = requiredString(args, "color");
      return toolResult(await getProductColorImage({ productId, color }));
    }
    case "mojem_quote_calculate": {
      const productId = requiredString(args, "product_id");
      const quantity = requiredInteger(args, "quantity", 1_000_000);
      const variantId = optionalString(args, "variant_id");
      const optionIds = optionalStringArray(args, "option_ids", 20);
      const designChanges = optionalInteger(args, "design_changes", 0, 50);
      return toolResult(await calculateQuote({ productId, quantity, variantId, optionIds, designChanges }));
    }
    case "mojem_order_request_create": {
      return toolResult({error:"Аудит. Отправка заявок отключена."}, true);
    }
    default:
      throw new Error(`Неизвестный инструмент: ${name}.`);
  }
}

function originIsAllowed(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  return origin === new URL(request.url).origin || allowedBrowserOrigins.has(origin);
}

function corsHeaders(request: Request): HeadersInit {
  const origin = request.headers.get("origin");
  if (!origin || !originIsAllowed(request)) return {};
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

export async function POST(request: Request) {
  if (!originIsAllowed(request)) return new Response("Forbidden", { status: 403 });
  const cors = corsHeaders(request);

  let message: JsonRecord | null;
  try {
    message = asRecord(await request.json());
  } catch {
    return jsonError(null, -32700, "Некорректный JSON.", 400, cors);
  }
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    return jsonError(null, -32600, "Некорректный JSON-RPC запрос.", 400, cors);
  }

  const id = (typeof message.id === "string" || typeof message.id === "number" || message.id === null)
    ? message.id as JsonRpcId
    : null;
  const isNotification = message.id === undefined;
  const params = asRecord(message.params) ?? {};

  if (isNotification) return new Response(null, { status: 202 });

  if (message.method === "initialize") {
    const requestedVersion = typeof params.protocolVersion === "string" ? params.protocolVersion : undefined;
    const protocolVersion = protocolVersions.includes(requestedVersion as typeof protocolVersions[number])
      ? requestedVersion
      : protocolVersions[0];
    return jsonResponse(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "mojem-catalog", version: "1.0.0" },
      instructions: "Используйте каталоговые инструменты для подбора, фотографий, палитры и точного расчёта. Инструмент mojem_order_request_create создаёт заявку в Mojem Bot только после явного согласия клиента на обработку персональных данных и с ключом доступа в заголовке Authorization.",
    }, 200, cors);
  }

  if (message.method === "ping") return jsonResponse(id, {}, 200, cors);
  if (message.method === "tools/list") return jsonResponse(id, { tools }, 200, cors);

  if (message.method === "tools/call") {
    const name = typeof params.name === "string" ? params.name : "";
    const args = asRecord(params.arguments) ?? {};
    if (!name) return jsonError(id, -32602, "Не указано имя инструмента.", 200, cors);
    try {
      return jsonResponse(id, await executeTool(name, args, request), 200, cors);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Не удалось выполнить инструмент.";
      return jsonResponse(id, toolResult({ error: message }, true), 200, cors);
    }
  }

  return jsonError(id, -32601, `Метод ${message.method} не поддерживается.`, 200, cors);
}

export async function GET() {
  return new Response(null, {
    status: 405,
    headers: { Allow: "POST, OPTIONS", "Cache-Control": "no-store" },
  });
}

export async function OPTIONS(request: Request) {
  if (!originIsAllowed(request)) return new Response(null, { status: 403 });
  return new Response(null, {
    status: 204,
    headers: {
      Allow: "POST, OPTIONS",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Accept, MCP-Protocol-Version, Authorization",
      "Cache-Control": "no-store",
      ...corsHeaders(request),
    },
  });
}
