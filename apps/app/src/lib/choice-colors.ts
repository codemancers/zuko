/** The colours a choice can take. The names are what the server stores; the classes are how each looks. */
export const CHOICE_COLORS = {
  gray: { label: 'Gray', dot: 'bg-zinc-400', badge: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300' },
  red: { label: 'Red', dot: 'bg-red-500', badge: 'bg-red-500/15 text-red-700 dark:text-red-300' },
  orange: {
    label: 'Orange',
    dot: 'bg-orange-500',
    badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300',
  },
  yellow: {
    label: 'Yellow',
    dot: 'bg-yellow-400',
    badge: 'bg-yellow-500/20 text-yellow-800 dark:text-yellow-300',
  },
  green: {
    label: 'Green',
    dot: 'bg-green-500',
    badge: 'bg-green-500/15 text-green-700 dark:text-green-300',
  },
  teal: { label: 'Teal', dot: 'bg-teal-500', badge: 'bg-teal-500/15 text-teal-700 dark:text-teal-300' },
  blue: { label: 'Blue', dot: 'bg-blue-500', badge: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' },
  purple: {
    label: 'Purple',
    dot: 'bg-purple-500',
    badge: 'bg-purple-500/15 text-purple-700 dark:text-purple-300',
  },
  pink: { label: 'Pink', dot: 'bg-pink-500', badge: 'bg-pink-500/15 text-pink-700 dark:text-pink-300' },
} as const;

export type ChoiceColor = keyof typeof CHOICE_COLORS;
export const CHOICE_COLOR_NAMES = Object.keys(CHOICE_COLORS) as ChoiceColor[];

export const isChoiceColor = (value: string): value is ChoiceColor => value in CHOICE_COLORS;

/** The colour a new choice starts with: the palette in turn, skipping gray, so a list is not one colour. */
export const startingColor = (position: number): ChoiceColor => {
  const bright = CHOICE_COLOR_NAMES.filter((name) => name !== 'gray');
  return bright[position % bright.length];
};
