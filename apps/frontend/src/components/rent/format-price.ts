/** Whole US dollars, e.g. "$1,200". */
export const formatPrice = (amount: number) =>
  `$${Math.round(amount).toLocaleString("en-US")}`;
