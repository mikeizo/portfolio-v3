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
    options: ['Chicken thighs', 'Shrimp', 'Pork chops', 'Salmon', 'Tofu', 'Ground beef']
  },
  {
    id: 'produce',
    title: 'Produce',
    options: ['Mushrooms', 'Sweet potato', 'Broccoli', 'Bell peppers', 'Spinach', 'Corn']
  },
  {
    id: 'equipment',
    title: 'Equipment',
    options: ['Cast iron pan', 'Grill', 'Air fryer', 'Blender', 'Sheet pan', 'Dutch oven']
  },
  {
    id: 'style',
    title: 'Style',
    options: ['Italian', 'Mexican', 'Thai', 'Comfort food', 'Street food', 'Breakfast']
  },
  {
    id: 'time',
    title: 'Time',
    options: ['30 min', '45 min', '20 min', '60 min', '35 min', '25 min'],
    choices: TIME_CHOICES
  }
]
