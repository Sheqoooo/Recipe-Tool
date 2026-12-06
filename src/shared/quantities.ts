/** Only reviewed preparation-specific portion weights, never a generic food density. */
export type QuantityContext={name:string;note?:string};
const units:Record<string,[string,number]>={
 g:['g',1],gramm:['g',1],kg:['g',1000],kilogramm:['g',1000],
 ml:['ml',1],milliliter:['ml',1],l:['ml',1000],liter:['ml',1000],
 oz:['g',28.349523125],lb:['g',453.59237],lbs:['g',453.59237],
 'fl oz':['ml',29.5735295625],
 el:['EL',1],tbsp:['EL',1],tl:['TL',1],tsp:['TL',1],stück:['Stück',1],stk:['Stück',1],
};
export const quantityNumber=(amount:number)=>amount.toLocaleString('de-DE',{maximumFractionDigits:12,useGrouping:false});
export const isCup=(unit:string)=>/^(?:us[- ]?)?cups?$/i.test(unit.trim());
export function normalizeQuantity(amount:number,unit:string,context?:QuantityContext):{amount:number;unit:string;rounded:boolean;basis?:string}{
 if(isCup(unit)){
  const description=((context?.name||'')+' '+(context?.note||'')).toLowerCase();
  const redCabbage=!!context&&/\b(?:rotkohl|rotkraut|blaukraut|red cabbage)\b/i.test(context.name)&&!/\bund\b|mixed|mischung/i.test(context.name);
  const incompatible=/gekocht|gegart|gebraten|gegrillt|geröstet|gebacken|fermentiert|eingelegt|getrocknet|pulver|püriert|pueriert|konzentrat|glas|dose|konserve|packed|gepresst|fest|dicht gepackt|cooked|pickled|dried|canned|boiled|roasted|powder|puree|concentrate/i.test(description);
  let grams:number|undefined,basis='';
  // USDA FDC 169977: raw shredded 70 g/cup, raw chopped 89 g/cup.
  if(redCabbage&&!incompatible){
   const shredded=/streifen|gehobelt|dünn geschnitten|duenn geschnitten|fein geschnitten|shredded|thinly sliced/.test(description);
   const chopped=/gehackt|gewürfelt|gewuerfelt|chopped/.test(description);
   if(shredded&&!chopped){grams=70;basis='Annahme: roh, in Streifen; USDA FDC 169977: 70 g je US-Cup. Schnitt und Füllung können abweichen.';}
   else if(chopped&&!shredded){grams=89;basis='Annahme: roh, gehackt; USDA FDC 169977: 89 g je US-Cup. Schnitt und Füllung können abweichen.';}
  }
  if(grams!==undefined){
   const exact=amount*grams;
   const increment=exact>=100?10:exact>=10?1:.1;
   const rounded=Math.round(exact/increment)*increment;
   return {amount:rounded>0?rounded:exact,unit:'g',rounded:true,basis};
  }
  // Whole-leaf cilantro weights do not justify weights for chopped/packed herbs.
  // With no matching portion weight, retain volume using European measures.
  const liquid=!!context&&/^(?:wasser|water|milch|milk|olivenöl|olivenoel|olive oil|sonnenblumenöl|rapsöl|gemüsebrühe|gemuesebruehe|brühe)$/i.test(context.name.trim());
  const exact=amount*236.5882365/(liquid?1:15);
  const increment=liquid?(exact>=100?5:1):exact>=1?.5:.125;
  const rounded=Math.round(exact/increment)*increment;
  const result=rounded>0&&Math.abs(rounded-exact)<=exact*.02?rounded:Math.round(exact*1000)/1000||exact;
  return {amount:result,unit:liquid?'ml':'EL',rounded:true,basis:liquid?'US-Volumenmaß, ca. 237 ml je US-Cup.':'Volumennäherung mit 15 ml je gestrichenem EL; gleiche Schnittform/Füllung wie in der Quelle, keine Gewichtsschätzung.'};
 }
 const key=unit.trim().toLowerCase(),conversion=units[key];
 if(!conversion)return {amount,unit,rounded:false};
 const [target,factor]=conversion,exact=amount*factor;
 let result=factor===1?amount:Math.round(exact*1e6)/1e6;
 if(exact>0&&result===0)result=exact;
 const imperial=['lb','lbs','oz','fl oz'].includes(key);
 // Preserve integer native metric amounts, counts, spoons and small metric doses.
 // Remove spurious large decimal weights/volumes as well as imperial precision.
 if(imperial||(['g','ml'].includes(target)&&exact>=100&&!Number.isInteger(result))){
  const increment=exact>=250?(target==='g'?10:5):exact>=100?5:exact>=10?1:exact>=1?.1:.01;
  const candidate=Math.round(exact/increment)*increment;
  // Never erase tiny quantities or introduce a change greater than two percent.
  if(candidate>0&&Math.abs(candidate-exact)<=exact*.02)result=Math.round(candidate*1e6)/1e6;
 }
 return {amount:result,unit:target,rounded:Math.abs(result-exact)>Math.max(1e-6,exact*1e-9)};
}

/** Convert only explicit step quantities, including actual partial amounts.
 * Never substitute an ingredient's recipe total or infer missing quantities. */
export function normalizeStepQuantities(text:string,ingredients:QuantityContext[]=[]):string{
 const number='(?:\\d+[ \\t]+\\d+/\\d+|\\d+/\\d+|\\d+(?:[.,]\\d+)?|[¼½¾])';
 const pattern=new RegExp('(^|[^\\p{L}\\p{N}.,/–-])('+number+')(?:[ \\t]*(–|-|bis)[ \\t]*('+number+'))?[ \\t]+(US[- ]?Cups?|cups?|fl oz|lbs?|oz|kg|g|ml|l)(?=$|[^\\p{L}])','giu');
 return text.replace(pattern,(match,prefix:string,raw:string,separator:string|undefined,upper:string|undefined,unit:string,offset:number)=>{
  // Do not convert just an upper end when the full range could not be parsed.
  if(/(?:\bbis|[–-])[ \t]*$/iu.test(text.slice(0,offset+prefix.length)))return match;
  const parse=(value:string)=>{
   if(/^\d{1,3}(?:\.\d{3})+$/.test(value))return NaN; // Ambiguous decimal/thousands separator.
   const fractions:Record<string,number>={'¼':.25,'½':.5,'¾':.75};
   const parts=value.trim().split(/[ \t]+/),fraction=parts.at(-1)!;
   const ratio=fraction.match(/^(\d+)\/(\d+)$/);
   return ratio?(Number(ratio[2])?Number(ratio[1])/Number(ratio[2])+(parts.length>1?Number(parts[0]):0):NaN):fractions[value]??Number(value.replace(',','.'));
  };
  const amount=parse(raw),second=upper===undefined?undefined:parse(upper);
  if(!Number.isFinite(amount)||second!==undefined&&!Number.isFinite(second))return match;
  const before=text.slice(0,offset+prefix.length),after=text.slice(offset+match.length).trimStart();
  const escape=(value:string)=>value.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const matches=ingredients.filter(i=>new RegExp('^'+escape(i.name)+'(?=$|[^\\p{L}\\p{N}])','iu').test(after)||new RegExp(escape(i.name)+'\\s*\\(\\s*(?:ca\\.\\s*)?$','iu').test(before));
  const normalized=normalizeQuantity(amount,unit,matches.length===1?matches[0]:undefined);
  if(second!==undefined){
   const end=normalizeQuantity(second,unit,matches.length===1?matches[0]:undefined);
   if(normalized.unit!==end.unit)return match;
   if(normalized.unit===unit&&normalized.amount===amount&&end.amount===second)return match;
   return prefix+quantityNumber(normalized.amount)+(separator==='bis'?' bis ':'–')+quantityNumber(end.amount)+' '+normalized.unit;
  }
  if(normalized.amount===amount&&normalized.unit===unit)return match;
  return prefix+quantityNumber(normalized.amount)+' '+normalized.unit;
 });
}
