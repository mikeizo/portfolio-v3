export type RandomizerCategoryId = 'protein' | 'produce' | 'equipment' | 'style' | 'time'

export interface RandomizerCategory {
  id: RandomizerCategoryId
  title: string
  /** 1 to 10 words; the first is what shows on load */
  options: string[]
  /** When set, words are picked from this list instead of typed */
  choices?: string[]
}

/** 20 to 60 minutes, 5 minutes apart, then no limit at all */
export const TIME_CHOICES = [
  ...Array.from({ length: 9 }, (_, i) => `${20 + i * 5} min`),
  'No limit'
]

/** Default words, used until a visitor saves their own */
export const randomizerCategories: RandomizerCategory[] = [
  {
    id: 'protein',
    title: 'Protein',
    options: ['Turkey', 'Steak', 'Chicken', 'Shrimp', 'Salmon', 'Tofu', 'Bison', 'Pork', 'Lamb']
  },
  {
    id: 'produce',
    title: 'Produce',
    options: ['Mushrooms', 'Sweet potatoes', 'Broccoli', 'Bok Choy', 'Spinach', 'Shallots', 'Zucchini', 'Carrots', 'Peppers']
  },
  {
    id: 'equipment',
    title: 'Equipment',
    options: ['Grill pan', 'Wok', 'Air fryer', 'Slow cooker', 'Sheet pan', 'Blender']
  },
  {
    id: 'style',
    title: 'Style',
    options: ['Italian', 'Mexican', 'Thai', 'Comfort food', 'Smashed', 'Fried', 'Breakfast', 'Sweet & Savory']
  },
  {
    id: 'time',
    title: 'Time',
    options: [...TIME_CHOICES],
    choices: TIME_CHOICES
  }
]
