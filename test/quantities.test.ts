import {it,expect} from 'vitest';
import {normalizeQuantity,normalizeStepQuantities} from '../src/shared/quantities.js';
it('unterscheidet geprüfte rohe Rotkohl-Schnittformen',()=>{
 expect(normalizeQuantity(3,'cup',{name:'Rotkohl',note:'roh, dünn geschnitten'})).toMatchObject({amount:210,unit:'g',rounded:true});
 expect(normalizeQuantity(3,'cup',{name:'Rotkohl',note:'roh, gehackt'})).toMatchObject({amount:270,unit:'g',rounded:true});
});
it.each(['gekocht, in Streifen','eingelegt, fein geschnitten','aus dem Glas, fein geschnitten','getrocknet, gehackt','fest gepackt, dünn geschnitten','fein geschnitten oder gehackt','ganze Blätter',''])('verwendet kein unpassendes Portionsgewicht: %s',note=>{
 const result=normalizeQuantity(3,'cup',{name:'Rotkohl',note});
 expect(result.unit).toBe('EL');expect(result.basis).toContain('keine Gewichtsschätzung');
});
it('wendet Rotkohl-Portionsgewichte nicht auf Weißkohl oder Zutatenmischungen an',()=>{
 for(const name of ['Weißkohl','Rotkohl und Weißkohl']){
  expect(normalizeQuantity(3,'cup',{name,note:'fein geschnitten'}).unit).toBe('EL');
 }
});
it('überträgt Blätter-Referenzgewichte nicht auf gehackten Koriander und erfindet keine Bundgröße',()=>{
 const result=normalizeQuantity(.5,'cup',{name:'frisches Koriandergrün',note:'gehackt'});
 expect(result).toMatchObject({amount:8,unit:'EL'});expect(result.basis).toContain('15 ml');
 expect(normalizeQuantity(.5,'cup',{name:'Wasser'})).toMatchObject({amount:120,unit:'ml'});
});
it('wendet die Referenz auch auf explizite Teilmengen und geklammerte Mengen an',()=>{
 const ingredient={name:'Rotkohl',note:'fein geschnitten'};
 expect(normalizeStepQuantities('Rotkohl (1 US cup) zugeben, den Rest später.',[ingredient])).toBe('Rotkohl (70 g) zugeben, den Rest später.');
 expect(normalizeStepQuantities('1/2 cup Rotkohl zugeben.',[ingredient])).toBe('35 g Rotkohl zugeben.');
});
it.each([
 [1,'lb',450,'g'],[.5,'lb',225,'g'],[1,'oz',28,'g'],[1,'fl oz',30,'ml'],
 [453.6,'g',450,'g'],[125,'g',125,'g'],[2.5,'g',2.5,'g'],[.005,'g',.005,'g'],
 [3,'cups',47.5,'EL'],[.5,'US-Cup',8,'EL'],[1.5,'EL',1.5,'EL'],[.3,'kg',300,'g']
])('normalisiert %s %s zu %s %s', (amount,unit,expected,target)=>{
 expect(normalizeQuantity(amount,unit)).toMatchObject({amount:expected,unit:target});
});
it('rundet sehr kleine umgerechnete Mengen nie auf null oder mit über zwei Prozent Fehler',()=>{
 for(const amount of [.0001,.001,.01,.1,1,7,13,99]){
  const result=normalizeQuantity(amount,'oz'),exact=amount*28.349523125;
  expect(result.amount).toBeGreaterThan(0);expect(Math.abs(result.amount-exact)).toBeLessThanOrEqual(exact*.02+1e-6);
 }
});
it('normalisiert eigene Schrittmengen statt Rezeptgesamtmengen einzusetzen',()=>{
 expect(normalizeStepQuantities('3 cups Rotkohl, 1/2 cup Koriander und 1 lb Lachs verwenden.',[{name:'Rotkohl',note:'dünn geschnitten'}])).toBe('210 g Rotkohl, 8 EL Koriander und 450 g Lachs verwenden.');
 expect(normalizeStepQuantities('1 1/2 cups Kohl und ½ cup Kräuter.')).toBe('23,5 EL Kohl und 8 EL Kräuter.');
});
it('erzeugt bei großen normalisierten Schrittmengen keine mehrdeutigen Tausenderpunkte',()=>{
 const text=normalizeStepQuantities('3 lb Lachs verarbeiten.');
 expect(text).toBe('1360 g Lachs verarbeiten.');expect(normalizeStepQuantities(text)).toBe(text);
});
it('überträgt beide Grenzen eines vollständigen Mengenbereichs ohne Teilmengen zu ersetzen',()=>{
 expect(normalizeStepQuantities('1–2 lb Lachs')).toBe('450–910 g Lachs');
 expect(normalizeStepQuantities('1-2 cups Rotkohl',[{name:'Rotkohl',note:'dünn geschnitten'}])).toBe('70–140 g Rotkohl');
 expect(normalizeStepQuantities('1 bis 2 cups Koriander')).toBe('16 bis 31,5 EL Koriander');
});
it.each(['1/0 cup Kräuter','1.000 g Mehl','Restliche Kräuter verwenden.','80 Grad für 30 Minuten.'])('verändert keine defekten Brüche oder fehlenden Mengen: %s',text=>{
 expect(normalizeStepQuantities(text)).toBe(text);
});
