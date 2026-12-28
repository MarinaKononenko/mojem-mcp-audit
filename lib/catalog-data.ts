export type PriceTier = { from: number; price: number };
export type CatalogVariant = { id: string; label: string; tiers: PriceTier[] };
export type CatalogOption = { id: string; name: string; price: number; isDrawing: boolean };
export type CatalogProduct = {
  id: string;
  name: string;
  articleCodes?: string[];
  variants: CatalogVariant[];
  options: CatalogOption[];
  designChangeEligible: boolean;
  imageUrl?: string;
  colors?: string[];
  site?: { constructorId:number; optionIds:Record<string,string>; url:string; captured:string; leadTime:string; sizes:Record<string,string>; designFee?:number;
    palette:import("./mojem-color-availability").ProductColorAvailability[] };
};

// Все численные значения вымышлены.
function demo(id:string, name:string, min:number):CatalogProduct {
  return {id,name:"Демо · "+name,colors:["Синий","Белый"],designChangeEligible:true,
    variants:[{id:"base",label:"Демо",tiers:[{from:min,price:120},{from:500,price:100}]}],
    options:[{id:"print",name:"Печать в 1 цвет",price:10,isDrawing:true},
      {id:"two",name:"Печать в 2 цвета",price:20,isDrawing:true}]};
}
export const catalog = [
  demo("0001","Силиконовые браслеты",100),
  demo("0423","Спортивные бутылки",10),
  demo("0323","Ремувки с карабином",50),
  demo("0210","Термокружки",10),
  demo("0469","Шнурки для телефона",50)
];
