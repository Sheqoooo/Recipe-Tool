import { describe,it,expect } from 'vitest';
import { validateRecipe } from '../src/shared/recipe.js';
import { recipe } from './fixtures.js';
describe('Rezeptvalidierung und Mengen',()=>{
  it('erhält unbekannte Portionen und Zeiten statt Werte zu erfinden',()=>{
    const result=validateRecipe({...recipe,servings:null,cook_minutes:null});expect(result.servings).toBeNull();expect(result.cook_minutes).toBeNull();expect(result.warnings.join()).toMatch(/Portion/);
  });
  it('normalisiert kg/l und erhält unbekannte Mengen',()=>{
    const result=validateRecipe({...recipe,ingredients:[{name:'Tomaten',amount:.3,unit:'kg',note:''},{name:'Milch',amount:1.5,unit:'l',note:''},{name:'Salz',amount:null,unit:'',note:'nach Geschmack'}]});
    expect(result.ingredients.map(i=>i.amount)).toEqual([300,1500,null]);
  });
  it('nutzt passende Portionsgewichte oder europäische Löffelmaße statt Cups und geratener Gewichte',()=>{
    const result=validateRecipe({...recipe,ingredients:[{name:'Rotkohl',amount:3,unit:'cups',note:'fein geschnitten'},{name:'Koriandergrün',amount:.5,unit:'cup',note:'gehackt, locker gefüllt'},{name:'Mehl',amount:1,unit:'US-Cup',note:''}]});
    expect(result.ingredients.map(i=>[i.amount,i.unit])).toEqual([[210,'g'],[8,'EL'],[16,'EL']]);
    expect(result.ingredients[0].note).toContain('fein geschnitten');expect(result.ingredients[1].note).toContain('locker gefüllt');
    expect(result.ingredients[0].note).toContain('USDA FDC 169977');
    expect(result.ingredients[1].note).toContain('keine Gewichtsschätzung');
    expect(validateRecipe(result)).toEqual(result);
  });
  it('rundet umgerechnete Gewichte nachvollziehbar und hält Schritte konsistent',()=>{
    const result=validateRecipe({...recipe,ingredients:[{name:'Lachs',amount:1,unit:'lb',note:'ohne Haut'}],steps:[{text:'1 lb Lachs anbraten. Zunächst 1/4 lb verwenden, den Rest später.',ingredient_indices:[0]}]});
    expect(result.ingredients[0]).toMatchObject({amount:450,unit:'g'});
    expect(result.ingredients[0].note).toContain('1 lb');expect(result.ingredients[0].note).toContain('gerundet');expect(result.ingredients[0].note).toContain('ohne Haut');
    expect(result.steps[0].text).toBe('450 g Lachs anbraten. Zunächst 115 g verwenden, den Rest später.');
    expect(validateRecipe(result)).toEqual(result);
  });
  it('entfernt bereits vom Modell erzeugte große Dezimal-Präzision, erhält aber native exakte Mengen',()=>{
    const values=[453.6,125,2.5,.005];
    const result=validateRecipe({...recipe,ingredients:values.map(amount=>({name:'Zutat',amount,unit:'g',note:''})),steps:[{text:'453,6 g Zutat verwenden.',ingredient_indices:[0]}]});
    expect(result.ingredients.map(i=>i.amount)).toEqual([450,125,2.5,.005]);
    expect(result.ingredients[0].note).toContain('453,6 g');expect(result.steps[0].text).toBe('450 g Zutat verwenden.');
  });
  it('leitet aus alten ml-Angaben keine ursprünglichen Cups oder Gewichte ab',()=>{
    const result=validateRecipe({...recipe,ingredients:[{name:'Rotkohl',amount:710,unit:'ml',note:'aus Cups'},{name:'Koriander',amount:null,unit:'cup',note:'Menge nicht angegeben'}]});
    expect(result.ingredients[0]).toEqual({name:'Rotkohl',amount:710,unit:'ml',note:'aus Cups'});
    expect(result.ingredients[1].amount).toBeNull();
  });
  it('erhält lange Quellhinweise vollständig und legt die Rundungsherkunft separat ab',()=>{
    const note='a'.repeat(300);
    const result=validateRecipe({...recipe,ingredients:[{name:'Lachs',amount:1,unit:'lb',note}]});
    expect(result.ingredients[0].note).toBe(note);
    expect(result.warnings.join()).toContain('1 lb');expect(result.warnings.join()).toContain('450 g');
    expect(validateRecipe(result)).toEqual(result);
  });
  it('weist nicht eindeutig lesbare Cup-Schrittmengen ab statt sie als Zielmaß zu speichern',()=>{
    expect(()=>validateRecipe({...recipe,steps:[{text:'1/0 cup Kräuter verwenden.',ingredient_indices:[0]}]})).toThrow(/nicht eindeutig/);
  });
  it.each([{title:''},{ingredients:[]},{steps:[]},{servings:0},{servings:Infinity},{prep_minutes:-1},{steps:[{text:'Kochen',ingredient_indices:[4]}]},{unknown:'field'}])('weist ungültige Daten ab: %j',change=>{expect(()=>validateRecipe({...recipe,...change})).toThrow();});
});
