# Business rules

These are the rules the code enforces. They are covered by the integration tests in `server/test/integration`.

## Money and quantity

* Money is stored as **integer paise**; quantities as **integer thousandths**. A line is `round(unit price × quantity)` in paise. There is no floating-point money anywhere in the database.
* A discount is shared between lines in proportion to their amounts (largest remainder, so the parts always add up exactly).
* GST is optional. *Exclusive*: tax is added on top. *Inclusive*: tax is shown as part of the price. Optional round-off to the nearest rupee is recorded separately on the bill.
* Whole-number units (Piece, Packet, Box, Bundle) reject fractional quantities. Kg, Gm, L, ML, Dozen and Meter allow decimals.

## Orders and stock

* **Stock is deducted exactly once per sale**, inside a database transaction, guarded by a `stockDeducted` flag and an idempotency key (`clientRequestId`). Held (`pending`) orders reserve nothing.
* Stock cannot go below zero unless the shop turns that on. A failed order changes nothing (the transaction rolls back).
* Order lines are **snapshots** (name, unit, price, cost, tax). Editing or deleting a product never changes an old bill.
* Order, invoice, return and purchase numbers are unique per shop and issued atomically.
* **Cancel**: stock is restored, money received is refunded, unpaid udhaar is removed from the customer’s ledger.
* **Return**: an unpaid balance on the order is cancelled first, the rest is refunded. Returned goods go back on the shelf only if marked *resalable*; damaged returns are not restocked.

## Udhaar (credit)

* Paying less than the total leaves the difference as udhaar and needs a customer. The customer’s khata is a signed ledger: sales add, payments subtract.
* A collection is applied to the **oldest unpaid bills first** and cannot exceed what the customer owes.

## Purchases

* Saving a purchase adds stock and (optionally) updates the product’s cost price. An unpaid part needs a supplier and is tracked as *you owe*.
* Cancelling a purchase takes the stock back out and fails if that stock has already been sold.

## Reports

* **Revenue** = what customers paid for goods sold (after returns, excluding tax).
* **Gross profit** = revenue − cost of goods sold (the purchase cost recorded on each order line at the time of sale).
* **Net profit** = gross profit − operating expenses − damaged / wasted stock written off at cost.
* Cancelled and held orders are never counted as sales. Periods are cut at midnight in the shop’s time zone (default `Asia/Kolkata`); the financial year starts on 1 April.

## Voice parsing

* A spoken price is the **line total** unless a rate marker is present (`रुपये किलो`, `rate`, `भाव`, `at … per`). Without a price the catalogue price is used.
* Units are converted to the product’s unit when possible (Gm ↔ Kg, ML ↔ L, Piece ↔ Dozen); incompatible units raise a note instead of guessing.
* Anything uncertain is flagged: unknown product, two equally likely matches, missing quantity, a price said without “rupees”. Flagged lines must be fixed or confirmed before the order can be saved.

## Security

* Passwords are hashed with bcrypt; JWTs are invalidated when the password changes or the account is switched off.
* Every query is scoped to the signed-in user’s shop; permissions are checked on the server for every route.
* Uploaded images are verified by content, limited in size, and served with `nosniff`.
