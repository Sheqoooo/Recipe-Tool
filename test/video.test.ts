import {it,expect,vi} from 'vitest';
import {videoLink,videoPlatform} from '../src/shared/video-platform.js';
import {socialDescription} from '../src/worker/social-description.js';
import {readWeb,transcriptSource} from '../src/worker/source.js';
import {localEnv} from './fixtures.js';
it.each(['https://www.youtube.com/shorts/abcdefghijk','https://youtu.be/abcdefghijk','https://www.youtube.com/watch?v=abcdefghijk'])('normalisiert YouTube %s',url=>expect(videoLink(url).href).toBe('https://www.youtube.com/watch?v=abcdefghijk'));
it('erkennt explizite Hosts, gültige Pfade und entfernt Tracking erst nach Secret-Prüfung',()=>{
 expect(videoPlatform(new URL('https://www.instagram.com/reel/abc/'))).toBe('instagram');
 expect(videoLink('https://www.instagram.com/reel/abc/?igsh=tracking').search).toBe('');
 expect(videoPlatform(new URL('https://instagram.com.attacker.example/reel/abc/'))).toBeUndefined();
 expect(()=>videoLink('https://www.instagram.com/reel/abc/?access_token=private')).toThrow();
 expect(()=>videoLink('https://www.tiktok.com/@cook')).toThrow();
 expect(videoLink('https://vm.tiktok.com/Example/').hostname).toBe('vm.tiktok.com');
});
it('liest Metadaten ohne Script-Ausführung und fordert bei Login-/Leertext eine Alternative',()=>{
 const caption='Zutaten: 200 g Tomaten, 100 g Reis. Den Reis kochen und die Tomaten würfeln. Alles mischen und servieren.';
 expect(socialDescription('<meta property="og:description" content="'+caption+'"><script>throw Error()</script>')).toBe(caption);
 expect(()=>socialDescription('<meta name="description" content="Log in to Instagram">')).toThrow();
});
const dns=()=>Response.json({Status:0,Answer:[{type:1,data:'93.184.216.34'}]});
it('liest eine öffentliche Rezeptbeschreibung nach DNS-Prüfung',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('dns-query')?dns():new Response('<meta name="description" content="Zutaten: 200 g Tomaten und 100 g Reis. Alles kochen, abschmecken und in einer großen Schüssel servieren.">',{headers:{'content-type':'text/html'}}));
 const source=await readWeb('https://www.instagram.com/reel/abc/',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:''},f as typeof fetch);
 expect(source.provenance).toBe('description');expect(source.text).toContain('200 g');
});
it('folgt höchstens einer externen Rezeptseite mit identischen SSRF-Prüfungen',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>{
  const url=String(input);if(url.includes('dns-query'))return dns();
  return new Response(url.includes('instagram.com')?'<meta name="description" content="Rezept: https://recipes.example/pasta">':'<h1>Pasta</h1><p>200 g Tomaten kochen.</p>',{headers:{'content-type':'text/html'}});
 });
 const source=await readWeb('https://www.instagram.com/reel/abc/',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:''},f as typeof fetch);
 expect(source.url).toBe('https://www.instagram.com/reel/abc/');expect(source.text).toContain('200 g Tomaten');
 expect(f.mock.calls.filter(c=>String(c[0]).includes('dns-query'))).toHaveLength(4);
});
it('sperrt private und geheime Weiterleitungen ohne deren Inhalt im Fehler zu wiederholen',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('dns-query')?dns():new Response(null,{status:302,headers:{Location:'https://recipes.example/path?access_token=PRIVATE_VALUE'}}));
 await expect(readWeb('https://vm.tiktok.com/Example/',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:''},f as typeof fetch)).rejects.toMatchObject({code:'PRIVATE_URL'});
 expect(f.mock.calls.some(c=>String(c[0]).includes('PRIVATE_VALUE'))).toBe(false);
});
it('erzeugt bei fehlender Beschreibung eine klare Alternative statt vorgetäuschter Videoanalyse',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('dns-query')?dns():new Response('<p>Log in</p>',{headers:{'content-type':'text/html'}}));
 await expect(readWeb('https://www.youtube.com/shorts/abcdefghijk',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:''},f as typeof fetch)).rejects.toMatchObject({code:'VIDEO_SOURCE_REQUIRED'});
});
it('akzeptiert ausdrücklich bereitgestellten Text aller drei Plattformen und prüft die Bestätigung',()=>{
 expect(transcriptSource('https://www.instagram.com/reel/abc/','Zutaten: 200 g Tomaten. In Stücke schneiden und kochen.',true,60).provenance).toBe('provided_text');
 expect(transcriptSource('https://www.tiktok.com/@cook/video/123','Zutaten: 200 g Tomaten. In Stücke schneiden und kochen.',true,60).kind).toBe('web');
 expect(()=>transcriptSource('https://www.tiktok.com/@cook/video/123','x'.repeat(80),false,60)).toThrow();
});
it('hält Veröffentlichungsdaten und allgemeine Kochwerbung nicht für Zutatenmengen',()=>{
 expect(()=>socialDescription('<meta name="description" content="November 12, 2026: EASY TOFU DÖNER. This recipe video shows a delicious dinner. Watch the full video for all ingredients!">')).toThrow();
});
const caption='Zutaten: 200 g Tomaten, 100 g Reis. Den Reis kochen und die Tomaten würfeln. Alles mischen und servieren.';
const publicJson=(value:unknown)=>'<script type="application/json">'+JSON.stringify(value)+'</script>';
it('bevorzugt eine auslesbare Rezeptbeschreibung vor längerem allgemeinem Metatext',()=>{
 expect(socialDescription('<meta name="description" content="'+('Log in to Instagram. '.repeat(30))+'"><meta property="og:description" content="'+caption+'">')).toBe(caption);
});
it.each([
 {code:'abc',caption:{text:caption}},
 {shortcode:'abc',edge_media_to_caption:{edges:[{node:{text:caption}}]}}
])('liest öffentliche JSON-Captions ausschließlich zum angefragten Reel',item=>{
 const html=publicJson({items:[{code:'other',caption:{text:caption+' Fremdes Rezept.'}},item]});
 expect(socialDescription(html,true,'abc')).toBe(caption);
 expect(()=>socialDescription(html,true,'missing')).toThrow();
 expect(()=>socialDescription(html)).toThrow();
});
it('verwirft fremde, mehrdeutige, ausführbare und zu tief verschachtelte JSON-Captions',()=>{
 const item={code:'abc',caption:{text:caption}};
 expect(()=>socialDescription(publicJson([{...item,code:'other'}]),true,'abc')).toThrow();
 expect(()=>socialDescription(publicJson([item,{...item,caption:{text:caption+' Andere Fassung.'}}]),true,'abc')).toThrow();
 expect(()=>socialDescription('<script>window.data='+JSON.stringify(item)+'</script>',true,'abc')).toThrow();
 let nested:unknown=item;for(let i=0;i<66;i++)nested={nested};
 expect(()=>socialDescription(publicJson(nested),true,'abc')).toThrow();
 expect(()=>socialDescription(publicJson({...item,caption:undefined,comments:[{text:caption}]}),true,'abc')).toThrow();
});
it('begrenzt auch öffentliche JSON-Captions auf 20 KB',()=>{
 expect(()=>socialDescription(publicJson({code:'abc',caption:{text:caption+'x'.repeat(20000)}}),true,'abc')).toThrow(/Textlimit/);
});
it('importiert eine öffentliche JSON-Caption ohne Medienabruf oder zusätzliche Plattformanfragen',async()=>{
 const f=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('dns-query')?dns():new Response(publicJson({items:[{code:'abc',caption:{text:caption}}]}),{headers:{'content-type':'text/html'}}));
 const source=await readWeb('https://www.instagram.com/reel/abc/?igsh=tracking',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:''},f as typeof fetch);
 expect(source).toMatchObject({url:'https://www.instagram.com/reel/abc/',text:caption,provenance:'description'});
 expect(source.video).toBeUndefined();expect(f).toHaveBeenCalledTimes(3);
});
it('akzeptiert gezählte Zutaten im konkreten Reel-Format ohne unnötige Videoanalyse',async()=>{
 // Reduced, synthetic regression for C_TEznUNarR: one metric quantity,
 // two counted ingredients and explicit ingredient/preparation sections.
 const text='Zutaten:\n4 Eigelb\nCirca 200 ml Olivenöl\n2 Knoblauchzehen\n\nZubereitung:\nÖl und Knoblauch in eine Form geben. Eigelb hinzufügen und vorsichtig im Ofen garen.';
 const f=vi.fn(async(input:RequestInfo|URL)=>String(input).includes('dns-query')?dns():new Response('<meta property="og:description" content="'+text+'">',{headers:{'content-type':'text/html'}}));
 const source=await readWeb('https://www.instagram.com/reel/C_TEznUNarR/?bqrl=MXY5Mzc3c2tiYXNmYQ==',{...localEnv({} as D1Database),RECIPE_ALLOWED_HOSTS:'',VIDEO_ANALYSIS_ENABLED:'true',MEDIA:{} as NonNullable<ReturnType<typeof localEnv>['MEDIA']>},f as typeof fetch);
 expect(source).toMatchObject({url:'https://www.instagram.com/reel/C_TEznUNarR/',text,provenance:'description'});
 expect(source.video).toBeUndefined();expect(f).toHaveBeenCalledTimes(3);
});
it.each([
 'Zutaten:\n4 Eigelb\n2 Knoblauchzehen\nDie Zubereitung steht ausschließlich im Video. Bitte anschauen und abonnieren!',
 '32 likes\n315 comments\nZubereitung:\nWatch the recipe video for all ingredients and instructions. Follow for more!',
 'Zutaten:\nOlivenöl\nZubereitung:\n30 Minuten garen\n80 Grad einstellen\nDieses Rezept findet ihr vollständig im Video.'
])('hält Zahlen außerhalb einer abgegrenzten Zutatenliste nicht für gezählte Zutaten',text=>{
 expect(()=>socialDescription('<meta name="description" content="'+text+'">')).toThrow();
});
