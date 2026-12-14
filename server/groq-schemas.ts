import { z } from "zod/v4";

// Keep server-side value checks out of the provider's restricted JSON Schema subset.
const text = z.string().trim().refine(value => value.length > 0);
const strings = z.array(text).refine(values => values.length > 0);
const namedBenefits = z.strictObject({ name: text, benefits: strings });

export const mirrorJournal = z.strictObject({
  patterns: strings,
  emotionalThemes: strings,
  insight: text,
  followUpQuestion: text,
});

export const mirrorSymbol = z.strictObject({
  psychological: text,
  spiritual: text,
  personalMessage: text,
  suggestion: text,
});

export const crystal = z.strictObject({
  name: text,
  scientificName: text,
  confidence: z.number().refine(value => value >= 0 && value <= 100),
  geological: z.strictObject({
    hardness: text,
    crystalSystem: text,
    composition: text,
    formation: text,
    locations: strings,
  }),
  metaphysical: z.strictObject({
    chakras: strings,
    element: text,
    zodiac: strings,
    vibration: z.number(),
    properties: strings,
    healingUses: text,
    emotionalUses: text,
    spiritualUses: text,
  }),
  sacredStories: z.strictObject({
    biblical: text,
    mythology: text,
    cultural: text,
    folklore: text,
  }),
  careGuide: z.strictObject({
    cleansing: strings,
    charging: strings,
    avoid: strings,
    pairsWith: strings,
  }),
  marketValue: z.strictObject({
    priceRange: text,
    rarity: text,
    collectibility: text,
    factors: strings,
    investmentNotes: text,
  }),
  numerologyLink: z.strictObject({ number: z.number(), reason: text }),
  funFact: text,
});

export const journal = z.strictObject({
  prompts: z.array(z.strictObject({
    prompt: text,
    followUp: text,
    affirmation: text,
    category: text,
  })).refine(items => items.length > 0),
});

export const quiz = z.strictObject({
  title: text,
  description: text,
  questions: z.array(z.strictObject({
    question: text,
    options: z.array(text).refine(items => items.length === 4),
    correctIndex: z.number().refine(index => Number.isInteger(index) && index >= 0 && index < 4),
    explanation: text,
  })).refine(items => items.length > 0),
});

export const rewrite = z.strictObject({
  rewrite: text,
  explanation: text,
  affirmation: text,
  practice: text,
});

export const salve = z.strictObject({
  oils: z.array(namedBenefits).refine(items => items.length > 0),
  crystals: z.array(namedBenefits).refine(items => items.length > 0),
  frequency: z.strictObject({ hz: text, name: text, description: text }),
  recipe: z.strictObject({ name: text, ingredients: strings, instructions: strings }),
  summary: text,
});

export const healingThread = z.strictObject({
  title: text,
  passages: z.array(z.strictObject({
    text,
    voice: text,
    resonance: text,
    journalPrompt: text,
  })).refine(items => items.length > 0),
});
