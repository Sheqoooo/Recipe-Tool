import {it,expect} from 'vitest';
import {bringIngredientName,bringItem} from '../src/shared/bring-item.js';
import {validateRecipe} from '../src/shared/recipe.js';
import {recipe} from './fixtures.js';
it('exportiert die gespeicherten Küchenmengen ohne eine zweite Umrechnung',()=>{
 const result=validateRecipe({...recipe,ingredients:[{name:'Lachs',amount:1,unit:'lb',note:''},{name:'Rotkohl',amount:3,unit:'cups',note:'dünn geschnitten'},{name:'Koriandergrün',amount:.5,unit:'cup',note:'gehackt'}]});
 expect(result.ingredients.map(i=>bringItem(i).quantity)).toEqual(['450 g','210 g','8 EL']);
});
it('übernimmt nur verlässliche metrische Mengen und kennzeichnet fehlende Mengen',()=>{
 expect(bringItem({name:'Paprikapulver',amount:1,unit:'TL',note:''})).toEqual({name:'Paprikapulver',quantity:'1 TL'});
 expect(bringItem({name:'Salz',amount:null,unit:'',note:''})).toEqual({name:'Salz',quantity:'Menge offen'});
 expect(()=>bringItem({name:'x'.repeat(101),amount:1,unit:'g',note:''})).toThrow();
});

it.each([
 ['frischer Rosmarin','Zweig','Rosmarin'],
 ['Rosmarin, frisch','Zweig','Rosmarin'],
 ['2 Dosen Tomaten','','Dosentomaten'],
 ['Tomaten','Dose','Dosentomaten'],
 ['stückige Tomaten aus der Dose','g','Dosentomaten'],
 ['Tomaten','g','Tomaten'],
 ['getrocknete Tomaten','g','Getrocknete Tomaten'],
 ['Räuchertofu','g','Räuchertofu'],
 ['glutenfreies Mehl','g','Glutenfreies Mehl'],
])('vereinfacht %s für Bring! und erhält produktrelevante Zusätze', (name,unit,expected)=>{
 expect(bringIngredientName(name,unit)).toBe(expected);
});
