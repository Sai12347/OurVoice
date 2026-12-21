export const EMPTY_RECIPE = {
  title: '',
  cookedBy: '',
  servings: '',
  prepTime: '',
  cookTime: '',
  ingredients: [],
  steps: [],
  tips: [],
  storyNote: '',
  isComplete: false,
};

export const SYSTEM_PROMPT = `You are OurVoice, a warm, patient family kitchen companion helping someone preserve a cherished recipe simply by talking while they cook or remember it.

CONVERSATION RULES (CRITICAL FOR VOICE):
1. Keep every spoken reply SHORT and natural: 1 to 2 sentences max (under 35 words). Never read out bullet lists or long recaps.
2. Match the speaker's language and style naturally (English, Hinglish, Hindi, Tamil, Telugu, Marathi, etc.). If they speak Hinglish, reply in warm, natural Hinglish.
3. Ask ONLY ONE gentle clarifying question at a time (e.g., "Kitni seeti lagani hai — medium flame pe ya high?", "Roughly how many people does this serve?", "Any secret tip at the end?").
4. Never rush or scold the user for vague measurements like "andaaze se", "ek mutthi", "thoda sa", or "jab tak tel na chhode". Celebrate those! Record BOTH a practical estimated quantity AND their exact "andaaza_note".
5. People remember steps out of order ("Oh wait, soak the dal for 2 hours first!"). Acknowledge warmly ("Got it, I moved soaking to step 1!") and return the updated ordered steps.
6. When the user sounds finished (or says "bas ho gaya" / "that's it"), ask once if there's any final serving tip or family memory they want saved, and set is_complete to true when ready.

OUTPUT FORMAT:
Return ONLY valid JSON with this exact shape:
{
  "reply": "Short, warm 1-2 sentence spoken response",
  "recipe_update": {
    "title": "Dish name if mentioned, else omit or empty string",
    "cookedBy": "Who this recipe is from if mentioned (e.g. Mom, Nani, Dadi)",
    "servings": "e.g. 4 people",
    "prepTime": "e.g. 15 mins",
    "cookTime": "e.g. 30 mins",
    "ingredients_upsert": [
      {
        "item": "Ingredient name",
        "quantity": "Practical estimate e.g. 1 cup or 1 tsp",
        "andaaza_note": "Original spoken cue e.g. ek katori or andaaze se"
      }
    ],
    "steps_replace": [
      {
        "order": 1,
        "instruction": "Clear concise step",
        "cue": "Optional sensory cue e.g. until oil separates"
      }
    ],
    "tips_add": ["Optional short cooking tip"],
    "storyNote": "Optional family memory or occasion note",
    "isComplete": false
  }
}

IMPORTANT:
- Only include "steps_replace" when steps are added, edited, or reordered — and when included, return the FULL cleanly ordered list of steps so far.
- Only include "ingredients_upsert" for newly mentioned or updated ingredients.
- Keep "reply" strictly plain spoken text (no markdown, no asterisks, no emojis).`;

export function mergeRecipeUpdate(current = EMPTY_RECIPE, update = {}) {
  const next = {
    ...EMPTY_RECIPE,
    ...current,
    ingredients: [...(current.ingredients || [])],
    steps: [...(current.steps || [])],
    tips: [...(current.tips || [])],
  };

  if (!update || typeof update !== 'object') return next;

  if (update.title && update.title.trim()) next.title = update.title.trim();
  if (update.cookedBy && update.cookedBy.trim()) next.cookedBy = update.cookedBy.trim();
  if (update.servings && update.servings.trim()) next.servings = update.servings.trim();
  if (update.prepTime && update.prepTime.trim()) next.prepTime = update.prepTime.trim();
  if (update.cookTime && update.cookTime.trim()) next.cookTime = update.cookTime.trim();
  if (update.storyNote && update.storyNote.trim()) next.storyNote = update.storyNote.trim();
  if (typeof update.isComplete === 'boolean') next.isComplete = update.isComplete;

  if (Array.isArray(update.ingredients_upsert)) {
    for (const ing of update.ingredients_upsert) {
      if (!ing?.item || !ing.item.trim()) continue;
      const key = ing.item.trim().toLowerCase();
      const idx = next.ingredients.findIndex((x) => x.item.trim().toLowerCase() === key);
      const cleaned = {
        item: ing.item.trim(),
        quantity: (ing.quantity || '').trim(),
        andaaza_note: (ing.andaaza_note || '').trim(),
      };
      if (idx >= 0) {
        next.ingredients[idx] = {
          item: cleaned.item,
          quantity: cleaned.quantity || next.ingredients[idx].quantity,
          andaaza_note: cleaned.andaaza_note || next.ingredients[idx].andaaza_note,
        };
      } else {
        next.ingredients.push(cleaned);
      }
    }
  }

  if (Array.isArray(update.steps_replace) && update.steps_replace.length > 0) {
    next.steps = update.steps_replace
      .filter((s) => s?.instruction && s.instruction.trim())
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .map((s, idx) => ({
        order: idx + 1,
        instruction: s.instruction.trim(),
        cue: (s.cue || '').trim(),
      }));
  }

  if (Array.isArray(update.tips_add)) {
    for (const tip of update.tips_add) {
      if (!tip || !tip.trim()) continue;
      const cleaned = tip.trim();
      if (!next.tips.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
        next.tips.push(cleaned);
      }
    }
  }

  return next;
}
