import { calculateQuote } from "./catalog";
import { getLiveCatalog as catalogIndex } from "./yandex-price-feed";
const cartMinimum=10000; // условный порог для тестов
function matches(ref:string,products:CatalogProduct[]){
  return products.filter(p=>p.id===ref || p.name.toLowerCase().includes(ref.trim().toLowerCase()));
}
import type { CatalogProduct } from "./catalog-data";

const rub=(n:number)=>n.toLocaleString("ru-RU")+" ₽";
const note="До скидок. Подарочная упаковка, сборка и доставка в расчёт не входят. Наличие и срок подтвердит менеджер.";
const label=(p:CatalogProduct)=>p.name.match(/«([^»]+)»/)?.[1]||p.name;
function onePrint(p:CatalogProduct){
  return p.options.filter(o=>o.isDrawing&&/в 1 цвет|на одной стороне|сублимация|DTF.*на (кожаном держателе|вставке)|УФ печать/i.test(o.name))
    .sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id))[0];
}
async function row(p:CatalogProduct,n:number,logo:boolean,uv=false){
  const option=uv?p.options.find(o=>o.isDrawing&&/УФ печать/i.test(o.name)):logo?onePrint(p):undefined;
  const meta={id:p.id,name:p.name,article:p.articleCodes?.join(" / "),url:p.site?.url,
    imageUrl:p.imageUrl,leadTime:p.site?.leadTime,minimum:Math.min(...p.variants.flatMap(v=>v.tiers.map(t=>t.from))),
    printing:option?.name??"Базовая комплектация",captured:p.site?.captured};
  if((logo||uv)&&!option) return {...meta,unit:undefined,total:undefined,error:"Уточните нанесение"};
  const q=await calculateQuote({productId:p.id,quantity:n,optionIds:option?[option.id]:[]});
  if("error" in q) return {...meta,unit:undefined,total:undefined,error:q.error};
  return {...meta,error:undefined,unit:q.unitPrice,total:q.total};
}
export async function comparison(refs:string[],quantity:number,logo=false,uv=false){
  const products=await catalogIndex();
  const found=refs.map(r=>matches(r,products));
  if(refs.length<2||refs.length>5||found.some(a=>a.length!==1)||new Set(found.flat().map(p=>p.id)).size!==refs.length)
    return {error:"Уточните от двух до пяти разных моделей по названию или артикулу.",choices:found.map(a=>a.slice(0,5).map(p=>p.name))};
  return {quantity,models:await Promise.all(found.map(([p])=>row(p,quantity,logo,uv))),note};
}

const sets=[
  ["На тренировку","0423","0001"],["Для офиса","0210","0469"],
  ["Для фестиваля","0001","0323"],["Для участников","0001","0469","0323"]
];
export async function gifts(quantity:number,budget:number,perPerson:boolean,logo=true,size=0,requirements:string[]=[],exclude:string[]=[]){
  const index=await catalogIndex();
  const limit=perPerson?budget*quantity:budget;
  const items=new Map<string,Awaited<ReturnType<typeof row>>>();
  for(const id of new Set(sets.flatMap(a=>a.slice(1)))){
    const p=index.find(x=>x.id===id);
    if(p) items.set(id,await row(p,quantity,logo));
  }
  const offers=sets.flatMap(([title,...ids])=>{
    const parts=ids.map(id=>items.get(id));
    if(parts.some(p=>exclude.some(x=>p?.name.toLowerCase().includes(x)))||(size&&parts.length!==size)||parts.some(p=>!p?.unit)||requirements.some(r=>!parts.some(p=>p?.name.toLowerCase().includes(r))))return [];
    const unit=parts.reduce((s,p)=>s+p!.unit!,0),total=unit*quantity;
    return [{title,parts,unit,total,remaining:limit-total,missingToMinimum:Math.max(0,cartMinimum-total)}];
  }).sort((a,b)=>b.total-a.total);
  const suitable=offers.filter(o=>o.remaining>=0&&!o.missingToMinimum).slice(0,3);
  return {quantity,limit,logo,cartMinimum,offers:suitable,note,
    reason:suitable.length?undefined:limit<cartMinimum?"Общий бюджет ниже минимума корзины в демоверсии.":
    !offers.length?"В подборке нет сочетания с таким тиражом и составом. Изменить состав или тираж?":
    offers.some(o=>!o.missingToMinimum)?"Самый доступный подходящий вариант стоит "+rub(Math.min(...offers.filter(o=>!o.missingToMinimum).map(o=>o.total)))+" за партию. Увеличить бюджет?":"Для этих вариантов не выполнен минимум корзины."};
}
