# Firebase setup (kareeb 20-30 minute, ek baar)

Computer chahiye jisme [Node.js 20+](https://nodejs.org) ho. Firebase ki screens ke naam thode badal sakte hain.

## Kharcha

**Spark (free) plan** kaafi hai, card nahi lagta. Firestore free limit: **50,000 read/din, 20,000 write/din, 1 GiB data**.

- Ek nayi entry = 1 read + 1 write. Edit ya delete mein badlav ka record bhi jata hai, to lagbhag dugna. 200 entries/din is limit ka chhota hissa hai.
- Naye phone par poora data ek baar aata hai: har record 1 read. 50,000 se zyada records hon to ek din mein poora nahi aayega, agle din aage badhega.
- Limit khatam ho to **Sync failed** dikhega. Entries phone mein safe rehti hain aur baad mein chali jati hain.

## 1. Project
[console.firebase.google.com](https://console.firebase.google.com) → **Create a project** → naam dein. Google Analytics ki zaroorat nahi.

## 2. Login
**Authentication → Get started → Sign-in method → Email/Password → Enable → Save**.

## 3. Database
**Firestore Database → Create database** → edition **Standard** → location **asia-south1 (Mumbai)** → **Production mode**. Location baad mein nahi badalti.

## 4. Web app
**Project settings (⚙) → Your apps → Web `</>`** → naam dein → Register. `firebaseConfig` dikhega.

## 5. Config
`public/js/config.js` kholein aur apni values bharein:

```js
export const firebaseConfig = {
  apiKey: 'AIza...',
  authDomain: 'aapka-project.firebaseapp.com',
  projectId: 'aapka-project',
  appId: '1:123:web:abc',
};
```

`emulator` ko `null` hi rehne dein. Ye values secret nahi hain. **Service account ya private key file is folder mein kabhi na rakhein.**

## 6. Rules aur website bhejein
Project folder mein:

```
npx firebase-tools@14 login
npx firebase-tools@14 use --add
npm run deploy
```

`use --add` mein apna project chunein, alias `default` rakhein. Deploy `firestore.rules` aur app dono bhejta hai, aur `https://aapka-project.web.app` jaisa pata deta hai.

Console mein **Firestore → Rules** par `function owner(uid)` dikhna chahiye. Rules ke bina sync nahi chalega.

## 7. Account banayein, phir darwaza band karein
1. App kholein → Settings → email, password (8+ akshar) → **Naya account**.
2. **Synced** dikhne ke baad: Console → **Authentication → Settings → User actions → Enable create (sign-up)** ko **off** karein. Isse koi aur aapke project par account nahi bana payega. (Bana bhi le to aapka data nahi dekh sakta.)

## Dikkat ho to

| Dikhe | Karein |
|---|---|
| Cloud ne mana kiya | Step 6 dobara: rules deploy nahi hue |
| Firestore database nahi mila | Step 3 |
| Login ya naya account band hai | Step 2 |
| Doosre account ka data | Pehle wale account se login karein |
| Cloud ka data galti se mit gaya | Phone par Settings → **Poora data dobara bhejein** |
