export type RandomizerCategoryId = 'protein' | 'produce' | 'equipment' | 'style' | 'time'

export interface RandomizerOption {
  /** Text shown on the wheel */
  label: string
  /** How the option reads inside the summary sentence */
  phrase: string
}

/** Exactly 6 options per wheel; the first is what shows on load */
export type RandomizerOptions = [
  RandomizerOption,
  RandomizerOption,
  RandomizerOption,
  RandomizerOption,
  RandomizerOption,
  RandomizerOption
]

export interface RandomizerCategory {
  id: RandomizerCategoryId
  title: string
  options: RandomizerOptions
}

export const randomizerCategories: RandomizerCategory[] = [
  {
    id: 'protein',
    title: 'Protein',
    options: [
      { label: 'Chicken thighs', phrase: 'chicken thighs' },
      { label: 'Shrimp', phrase: 'shrimp' },
      { label: 'Pork chops', phrase: 'pork chops' },
      { label: 'Salmon', phrase: 'salmon' },
      { label: 'Tofu', phrase: 'tofu' },
      { label: 'Ground beef', phrase: 'ground beef' }
    ]
  },
  {
    id: 'produce',
    title: 'Produce',
    options: [
      { label: 'Mushrooms', phrase: 'mushrooms' },
      { label: 'Sweet potato', phrase: 'sweet potato' },
      { label: 'Broccoli', phrase: 'broccoli' },
      { label: 'Bell peppers', phrase: 'bell peppers' },
      { label: 'Spinach', phrase: 'spinach' },
      { label: 'Corn', phrase: 'corn' }
    ]
  },
  {
    id: 'equipment',
    title: 'Equipment',
    options: [
      { label: 'Cast iron pan', phrase: 'a cast iron pan' },
      { label: 'Grill', phrase: 'a grill' },
      { label: 'Air fryer', phrase: 'an air fryer' },
      { label: 'Blender', phrase: 'a blender' },
      { label: 'Sheet pan', phrase: 'a sheet pan' },
      { label: 'Dutch oven', phrase: 'a Dutch oven' }
    ]
  },
  {
    id: 'style',
    title: 'Style',
    options: [
      { label: 'Italian', phrase: 'Italian style' },
      { label: 'Mexican', phrase: 'Mexican style' },
      { label: 'Thai', phrase: 'Thai style' },
      { label: 'Comfort food', phrase: 'comfort food style' },
      { label: 'Street food', phrase: 'street food style' },
      { label: 'Breakfast', phrase: 'breakfast style' }
    ]
  },
  {
    id: 'time',
    title: 'Time',
    options: [
      { label: '30 min', phrase: '30 minutes' },
      { label: '45 min', phrase: '45 minutes' },
      { label: '20 min', phrase: '20 minutes' },
      { label: '60 min', phrase: '60 minutes' },
      { label: '35 min', phrase: '35 minutes' },
      { label: '25 min', phrase: '25 minutes' }
    ]
  }
]

/** Turns one landed option per category into the summary sentence */
export const describeChallenge = (picks: Record<RandomizerCategoryId, RandomizerOption>): string =>
  `${picks.protein.label} with ${picks.produce.phrase}, ${picks.style.phrase}, using ${picks.equipment.phrase}, in ${picks.time.phrase}.`
