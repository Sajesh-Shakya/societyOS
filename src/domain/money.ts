export const roundGbp = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

const GBP = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" });
const GBP_WHOLE = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });

/** "£1,250" for whole pounds, "£12.50" otherwise. */
export const formatGbp = (value: number): string =>
  Number.isInteger(roundGbp(value)) ? GBP_WHOLE.format(value) : GBP.format(value);
