// Removes WELCOME30's total-use limit (owner approved, Dec 13 2026). "First pickup only" still
// keeps it to one use per customer.
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();

(async () => {
  const ref = db.collection("discountCodes").doc("WELCOME30");
  await ref.update({ maxRedemptions: FieldValue.delete() });
  console.log("WELCOME30 now:", JSON.stringify((await ref.get()).data()));
})().catch((e) => { console.error(e); process.exit(1); });
