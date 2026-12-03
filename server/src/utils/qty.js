// Quantities are stored as integer thousandths ("milli" units) so 1.5 Kg is 1500 and 0.1 + 0.2 === 0.3 exactly.

export const toMilli = (quantity) => Math.round(Number(quantity) * 1000 + (Number(quantity) < 0 ? -1e-9 : 1e-9));
export const fromMilli = (milli) => Number(milli || 0) / 1000;

/** Line amount in paise: unit price (paise per unit) x quantity, rounded once. */
export const lineAmount = (unitPricePaise, quantityMilli) => Math.round((unitPricePaise * quantityMilli) / 1000);

/** Pro-rata share, e.g. refund for part of a line. */
export const proRata = (totalPaise, partMilli, wholeMilli) => (wholeMilli ? Math.round((totalPaise * partMilli) / wholeMilli) : 0);

export const isWhole = (milli) => milli % 1000 === 0;
