// Decides what the user wants from a chat message, using simple keyword rules (no AI call):
//   'plan'      -> build a daily/weekly meal plan
//   'recipes'   -> show recipe cards (default, same as before)
//   'info'      -> a general food / health question: answer in text, at most 1 recipe card
//   'ambiguous' -> the rules cannot tell (the AI may be asked, see classifyIntentWithAI)

const PLAN = /\b(plans?|weekly|week|daily|7[- ]?day)\b/i;

// A question that starts like this is usually asking for knowledge, not for a recipe
const INFO_START = /^\s*(why|is|are|was|were|should|shouldn'?t|does|do|did|can|could|will|would|how much|how many|how long|how often|how does|how do|what is|what are|what's|whats|which is|are there)\b/i;
const INFO_WORDS = /\b(benefits?|good for|bad for|healthy|unhealthy|safe|side effects?|effects? of|difference between|versus|myth|true that|worth it|enough|too much|too little|important|necessary|harmful|causes?|affects?|metabolism|cholesterol|diabetes|blood sugar|bmi)\b/i;

// Words that clearly ask for food to cook or eat
const RECIPE_REQ = /\b(recipes?|ideas?|suggest(ions?)?|give me|show me|what can i (cook|make|eat|have)|what should i (cook|make|eat|have)|something to (cook|eat|make)|how to (make|cook|prepare)|i have|i've got|using|leftovers?|dinner|lunch|breakfast|snacks?|dessert|high[- ]protein|low[- ]carb|low[- ]calorie|low[- ]fat|under \d+|quick|easy|cook|prepare)\b/gi;

export function detectIntent(message) {
  const info = (INFO_START.test(message) ? 2 : 0) + (INFO_WORDS.test(message) ? 1 : 0) + (/\?\s*$/.test(message) && (INFO_START.test(message) || INFO_WORDS.test(message)) ? 1 : 0);
  const asks = Math.min((message.match(RECIPE_REQ) || []).length, 3) * 2;
  const plan = PLAN.test(message) ? 3 : 0;
  const food = Math.max(asks, plan);

  if (info === 0 && food === 0) return 'recipes'; // nothing recognised: behave as before
  if (info === food) return 'ambiguous';
  if (info > food) return 'info';
  return plan >= asks && plan > 0 ? 'plan' : 'recipes';
}

// Words of the message that could be part of a dish name (used to find "clearly relevant" recipes)
const STOP = new Set(('about after again also always been before being between both could does doing each every from good have having '
  + 'into just like make many more most much only other over should some such than that their them then there these they this those '
  + 'through very what when where which while will with would your important healthy better best daily every eating meals meal '
  + 'week weeks food foods whats whether really enough often long much').split(' '));
export function significantWords(message) {
  const words = message.toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 4 && !STOP.has(w));
  return [...new Set(words)];
}
