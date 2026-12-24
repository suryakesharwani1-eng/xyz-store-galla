# XYZ STORE Galla

Kirana dukan ka roz ka galla, cash aur udhaar. Android phone par install hota hai, bina internet ke chalta hai, aur chaho to Firebase cloud par backup leta hai.

## Computer par chalana (dekhne ke liye)

[Node.js 20+](https://nodejs.org) chahiye. Is folder mein:

```
npm start
```

Browser mein `http://localhost:5173` kholein. `index.html` par seedha double-click na karein, aise app nahi chalta.

## Phone par lagana

Phone par install karne ke liye app ka ek `https://` pata chahiye. [docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md) mein poora tareeka hai: Firebase project, login, database, rules aur website, ek saath.

Phir phone par:

1. **Chrome** mein apna pata kholein, jaise `https://aapka-project.web.app` (Incognito mein nahi).
2. **⋮ menu → Add to Home screen → Install**. Ya app mein **Settings → App install karein**.
3. Home screen ke **Galla** icon se kholein.
4. **Settings** mein login karein. Upar **Synced** dikhna chahiye.

Hamesha ek hi pata aur ek hi browser istemal karein. Alag browser ka data alag hota hai.

## Roz ka istemal

1. Subah: Home par **Opening cash** dekhein. Kal ki closing apne aap aati hai, galat ho to badlein.
2. Din bhar: **Sale likhein → amount → CASH ya UPI**. Ek tap mein save, screen agli sale ke liye taiyaar. **Calculator** alag screen par hai; uska jawab ek tap mein sale mein bheja ja sakta hai. Udhaar ya split ke liye **Udhaar / Split**.
3. Raat: **Galla band karein → cash ginkar likhein**. Kam ya zyada app batayega.
4. Khata-bahi ka purana udhaar: **Udhaar diya → Purana baqaya**. Ye aaj ki sale mein nahi judta.

## Khud jaanchein

**Offline:** app ek baar khol lein → Airplane mode on → app band karke dobara kholein → ek sale likhein. Upar **Pending sync (1)** dikhega. Airplane mode off karein, kuch second mein **Synced**.

**Cloud backup:** doosre phone ya computer par wahi pata khol kar usi account se login karein. Saari entries aa jani chahiye.

**Backup file:** Settings → **Backup test karein**. Ye backup banakar alag jagah wapas laata hai aur asli data se milata hai. Asli data nahi chhedta.

## Files

| File | Kaam |
|---|---|
| `public/js/ledger.js` | **Hisaab ke saare niyam.** Balance, galla, reports yahin nikalte hain |
| `public/js/store.js` | Har save, edit, delete yahin se hota hai: jaanch, phone mein save, badlav ka record |
| `public/js/db.js` | Phone ka database (IndexedDB) |
| `public/js/sync.js` | Cloud sync aur login |
| `public/js/backup.js` | JSON backup/restore aur CSV |
| `public/js/screens/` | Screens: home, forms, txns, udhaar, galla, reports, settings |
| `public/js/config.js` | **Aapki Firebase config yahan** |
| `public/sw.js` | Offline chalne ke liye |
| `firestore.rules` | Cloud ki suraksha |
| `tests/` | Hisaab, app aur sync ke tests |

Code badalne ke baad `npm run deploy`. Ye `sw.js` ka version khud badal deta hai; phone par "naya version" ka message aayega.
Kisi aur hosting par daalna ho to pehle `npm run update-sw` chalayein, warna phone purana version hi dikhayega.

## Tests

```
npm test            hisaab ke niyam (sirf Node chahiye)
npm run test:e2e    asli app phone-size browser mein (Playwright chahiye)
npm run test:sync   do phone, conflict, suraksha rules (Playwright + Java chahiye)
```

## Seemayein

- Profit ka hisaab nahi hai. Sale, cash aur munafa alag cheezein hain.
- Malik ka galle se ghar ke liye cash nikalna ya galle mein cash dalna: iske liye alag entry type nahi hai.
- App ka apna PIN nahi hai. Browser app mein 4 ank ka PIN asli suraksha nahi deta; phone ka lock istemal karein.
- Phone ka data phone ke andar encrypt nahi hota, phone ke lock par nirbhar hai.
- Din raat 12 baje (India time) badalta hai.
