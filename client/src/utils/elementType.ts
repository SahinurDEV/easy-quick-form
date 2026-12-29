/**
 * "Date Range" -> "date-range": the type of the element a button of the
 * builder adds, from its English name.
 */
export const elementTypeOf = (text: string) =>
  text.toLowerCase().replace(' ', '-');
