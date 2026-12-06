import { z } from 'zod';
import { AppError } from './errors.js';
import type { RecipeData } from './types.js';
import {isCup,normalizeQuantity,normalizeStepQuantities,quantityNumber} from './quantities.js';

const short = z.string().max(300);
export const recipeSchema = z.object({
  title: z.string().min(1).max(200), description: z.string().max(1500),
  servings: z.number().positive().max(1000).nullable(),
  prep_minutes: z.number().nonnegative().max(10080).nullable(),
  cook_minutes: z.number().nonnegative().max(10080).nullable(),
  ingredients: z.array(z.object({ name: short.min(1), amount: z.number().nonnegative().max(1e6).nullable(),
    unit: z.string().max(30), note: short }).strict()).min(1).max(200),
  steps: z.array(z.object({ text: z.string().min(1).max(3000),
    ingredient_indices: z.array(z.number().int().nonnegative().max(199)).max(200) }).strict()).min(1).max(100),
  warnings: z.array(z.string().max(500)).max(20),
}).strict();

export function validateRecipe(input: unknown): RecipeData {
  const parsed = recipeSchema.safeParse(input);
  if (!parsed.success) throw new AppError('INVALID_RECIPE', 'Kein vollständiges gültiges Rezept erkannt. Es wurde nichts gespeichert.', 422);
  const recipe = parsed.data;
  const sourceIngredients=recipe.ingredients.map(i=>({...i,name:i.name.trim()}));
  recipe.title=recipe.title.trim();
  if(!recipe.title||recipe.ingredients.some(i=>!i.name.trim())||recipe.steps.some(s=>!s.text.trim()))throw new AppError('INVALID_RECIPE','Leere Rezeptangaben sind nicht erlaubt.',422);
  for (const item of recipe.ingredients) {
    item.name=item.name.trim();
    if(item.amount===null&&!item.note.trim())item.note='Menge unbekannt; bitte Quelle prüfen.';
    if(item.amount===null&&isCup(item.unit))item.unit='';
    if(item.amount!==null){
      const original=quantityNumber(item.amount)+' '+item.unit;
      const normalized=normalizeQuantity(item.amount,item.unit,item);
      let note='';
      if(normalized.rounded)note='Vor Rundung: '+original+'; küchentauglich gerundet auf ca. '+quantityNumber(normalized.amount)+' '+normalized.unit+'.';
      else if(normalized.unit!==item.unit&&['lb','lbs','oz','fl oz'].includes(item.unit.trim().toLowerCase()))note='Quelle: '+original+'.';
      if(normalized.basis)note='Ausgang: '+original+'; ca. '+quantityNumber(normalized.amount)+' '+normalized.unit+'. '+normalized.basis;
      if(note&&!item.note.includes(note)){
        if((item.note+' '+note).trim().length<=300)item.note=(item.note+' '+note).trim();
        else if(recipe.warnings.includes(item.name+': '+note)){/* Already retained by a previous validation. */}
        else if(recipe.warnings.length<20)recipe.warnings.push(item.name+': '+note);
        else throw new AppError('INVALID_RECIPE','Für den Hinweis zur Mengenübertragung fehlt Platz. Bitte Rezeptangaben kürzen.',422);
      }
      item.unit=normalized.unit;item.amount=normalized.amount;
    }
    if (item.amount !== null && item.amount > 1e6) throw new AppError('INVALID_RECIPE', 'Eine Zutatenmenge ist zu groß.', 422);
  }
  for (const step of recipe.steps) {
    if (step.ingredient_indices.some(i => i >= recipe.ingredients.length))throw new AppError('INVALID_RECIPE', 'Ein Arbeitsschritt verweist auf eine unbekannte Zutat.', 422);
    step.text=normalizeStepQuantities(step.text,step.ingredient_indices.map(i=>sourceIngredients[i]));
    if(/\b(?:us[- ]?)?cups?\b/i.test(step.text))throw new AppError('INVALID_RECIPE','Ein US-Cup-Maß im Arbeitsschritt ist nicht eindeutig übertragbar. Bitte Mengenangabe prüfen.',422);
  }
  if (recipe.servings === null && recipe.warnings.length<20 && !recipe.warnings.some(w => /portion/i.test(w))) recipe.warnings.push('Portionenzahl fehlt; bitte Quelle prüfen.');
  for (const [index, item] of recipe.ingredients.entries()) {
    if (item.amount !== null && !recipe.steps.some(s => s.ingredient_indices.includes(index))) {
      const warning=`Zutat ${item.name}: Zuordnung zu einem Arbeitsschritt bitte prüfen.`;
      if (recipe.warnings.length < 20&&!recipe.warnings.includes(warning)) recipe.warnings.push(warning);
    }
  }
  return recipeSchema.parse(recipe);
}

