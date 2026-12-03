import mongoose from 'mongoose';
import { toMilli, fromMilli } from '../utils/qty.js';

export const { Schema } = mongoose;

export const ref = (model, extra = {}) => ({ type: Schema.Types.ObjectId, ref: model, ...extra });

const wholeNumber = { validator: Number.isSafeInteger, message: '{PATH} must be a whole number' };
/** Money in integer paise. */
export const paise = (extra = {}) => ({ type: Number, default: 0, validate: wholeNumber, ...extra });
/** Quantity in integer thousandths. */
export const milli = (extra = {}) => ({ type: Number, default: 0, validate: wholeNumber, ...extra });

export const schemaOptions = {
  timestamps: true,
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform(_doc, ret) {
      delete ret.id;
      return ret;
    },
  },
  toObject: { virtuals: true },
};

/** Expose `stock` (decimal) on top of the stored `stockMilli` (integer). Same for every name given. */
export function addQuantityVirtuals(schema, names) {
  for (const name of names) {
    schema
      .virtual(name)
      .get(function getQty() { return fromMilli(this[`${name}Milli`]); })
      .set(function setQty(value) { this[`${name}Milli`] = toMilli(value); });
  }
}
