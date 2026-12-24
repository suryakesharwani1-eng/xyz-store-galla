# Plan: architecture, data aur sync

## Architecture

```
Screens -> store.js (jaanch) -> IndexedDB  <- asli khata, phone mein
                                    |
                                  outbox  -> sync.js -> Firestore (copy)
```

Vanilla JavaScript, koi framework ya build step nahi. Firebase SDK `public/vendor/` mein saath hai, isliye offline bhi load hota hai.

## Data model

Paisa hamesha poore **paise** mein (₹160.50 = 16050), taaki jod mein farak na aaye.

| Store | Kya hai |
|---|---|
| `txns` | `sale` {amount, cash, upi, credit}, `oldcredit`, `repayment`, `supplier`, `expense` |
| `customers` | naam, mobile, note |
| `days` | id = date. opening, actual, band karte waqt ka expected, note |
| `audit` | har edit, delete, opening/closing badlav aur sync conflict: pehle aur baad |
| `settings` | dukan ka naam |
| `outbox`, `meta` | sirf is phone ke: bhejne wali list, sync ka nishaan |

**Balance kahin save nahi hota.** Har total entries se taaza nikalta hai, isliye purani entry badalne par sab apne aap sahi hota hai.

Udhaar sale ek hi `sale` entry hai jiske andar `credit` hissa hai. Isliye sale aur udhaar alag-alag nahi ho sakte.

## Screens

Home · Entries (search, filter, CSV) · Udhaar → customer khata · Reports (mahina ya date se date) · Settings
Forms: Sale, Udhaar diya, Udhaar mila, Supplier, Kharcha · Galla band · Purane closing · Suppliers · Badlav ka record · Conflict

## Hisaab ke faisle

- Opening na likhi ho to pichhle din ka gina hua cash. Galla band nahi hua tha to expected cash, "andaaza" likh kar.
- Galla band karte waqt opening pakki ho jati hai. Baad mein entry badle to gina hua cash nahi badalta, nishaan dikhta hai.
- Baqaya kisi bhi din minus nahi ho sakta: repayment, purani date, edit aur delete sab par jaanch. Zyada paisa aaye to app poochta hai.
- Usi din usi customer ka utna hi repayment dobara ho to app poochta hai.

## Sync

1. Har badlav aur uski `outbox` entry **ek hi** transaction mein save hoti hai: ya dono, ya koi nahi.
2. Har record ki pakki ID, `rev` (cloud version) aur `mut` (is badlav ki ID) hoti hai.
3. **Pull:** cloud se wo record jo pichhle nishaan ke baad badle.
4. **Push:** har record ke liye Firestore transaction. `rev` milta hai to likho. `mut` pehle se wahan hai to pichhli koshish pahunch gayi thi, dobara mat likho. Isse duplicate nahi bante.
5. **Conflict** (dono phone ne wahi entry badli): baad wala badlav rehta hai. Hara hua version usi transaction mein `audit` mein save hota hai, aur Settings mein ek touch se wapas aata hai.
6. **Delete** sirf nishaan hai (`deleted: true`), taaki doosre phone ko pata chale.

"Baad wala" phone ki ghadi se tay hota hai. Phone mein automatic time on rakhein.

Firestore *Lite* isliye chuna kyunki uski apni offline queue nahi hoti. Do queue hoti to duplicate ka khatra rehta.

Sync kab: save ke 2-3 second baad, internet aane par, app kholne par, aur khuli app mein har 5 minute.
