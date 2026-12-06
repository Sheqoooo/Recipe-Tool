import {parse,type DefaultTreeAdapterMap} from 'parse5';
import {AppError} from '../shared/errors.js';
type Node=DefaultTreeAdapterMap['node'];
export function socialDescription(html:string,requireRecipe=true,instagramCode?:string):string{
 const values:string[]=[],json:{value:unknown;depth:number}[]=[];const stack:Node[]=[parse(html)];
 while(stack.length){
  const node=stack.pop()!;
  if('tagName'in node&&node.tagName==='meta'){
   const attr=(name:string)=>node.attrs.find(a=>a.name===name)?.value||'';
   if(['og:description','description','twitter:description'].includes((attr('property')||attr('name')).toLowerCase()))values.push(attr('content').trim());
  }
  if(instagramCode&&'tagName'in node&&node.tagName==='script'&&node.attrs.some(a=>a.name==='type'&&a.value.toLowerCase()==='application/json')){
   const raw=node.childNodes.filter(n=>n.nodeName==='#text').map(n=>'value'in n?n.value:'').join('');
   try{json.push({value:JSON.parse(raw),depth:0});}catch{/* Public data only; never execute scripts. */}
  }
  if('childNodes'in node)for(const child of node.childNodes)stack.push(child);
 }
 const captions=new Set<string>();let visited=0,bounded=true;
 while(json.length){
  const {value,depth}=json.pop()!;
  if(++visited>50000||depth>64){bounded=false;break;}
  if(!value||typeof value!=='object')continue;
  const record=value as Record<string,unknown>;
  if(record.code===instagramCode||record.shortcode===instagramCode){
   // Only the requested post's own caption, never comments or recommendations.
   const caption=record.caption;
   if(caption&&typeof caption==='object'&&'text'in caption&&typeof caption.text==='string')captions.add(caption.text.trim());
   const edges=record.edge_media_to_caption as {edges?:{node?:{text?:unknown}}[]}|undefined;
   if(Array.isArray(edges?.edges)&&edges.edges.length===1&&typeof edges.edges[0]?.node?.text==='string')captions.add(edges.edges[0].node.text.trim());
  }
  for(const entry of Object.values(record))json.push({value:entry,depth:depth+1});
 }
 if(bounded&&captions.size===1)values.push([...captions][0]);
 const candidates=values.filter(Boolean).sort((a,b)=>b.length-a.length);
 const text=(requireRecipe?candidates.find(hasRecipeEvidence):candidates[0])||'';
 if(requireRecipe&&!text)throw new AppError('VIDEO_SOURCE_REQUIRED','Die Videobeschreibung enthält kein ausreichend auslesbares Rezept. Bitte Beschreibung oder Transkript bereitstellen.',422);
 if(new TextEncoder().encode(text).byteLength>20000)throw new AppError('SOURCE_TOO_LARGE','Die Videobeschreibung überschreitet das Textlimit.',413);
 return text;
}
function hasRecipeEvidence(text:string):boolean{
  // A publication date, view count or "recipe video" alone is not ingredient evidence.
  const quantities=text.match(/(?:\d+(?:[.,/]\d+)?|[¼½¾])\s*(?:g|kg|mg|ml|l|cups?|tbsps?|tsps?|tb|oz|lbs?|EL|TL|Stück|Zweige?|Dosen?|cloves?|blocks?|cans?|tablespoons?|teaspoons?)\b/gi)||[];
 // Counted ingredients (e.g. "4 Eigelb") need no weight/unit. Restrict this
 // alternative to ingredient lines before an explicit preparation heading.
 const section=text.split(/\b(?:zutaten|ingredients)\s*:\s*/i)[1];
 const parts=section?.split(/\b(?:zubereitung|anleitung|preparation|instructions|directions|method)\s*:\s*/i);
 const counted=parts&&parts.length>1?(parts[0].match(/^[ \t]*(?:[-•*][ \t]*)?\d+(?:[.,/]\d+)?[ \t]+\p{L}[\p{L}\t ,()-]*\r?$/gmu)||[]).length:0;
 return text.length>=80&&(quantities.length>=2||counted>=2)&&/\b(?:zutaten|ingredients|recipe|rezept|kochen|backen|cook|add|mix|bake|fry|heat|mischen|schneiden)\b/i.test(text);
}
