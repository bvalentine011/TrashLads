// Creates the WELCOME30 code (30% off a new customer's first pickup) if it doesn't exist yet.
// After that, manage codes in the app: Account → Discount codes (owner).
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");

initializeApp();
const db = getFirestore();

(async () => {
  const ref = db.collection("discountCodes").doc("WELCOME30");
  const snap = await ref.get();
  if (snap.exists) {
    console.log("WELCOME30 already exists; left it as it is:", JSON.stringify(snap.data()));
    return;
  }
  await ref.set({
    code: "WELCOME30",
    description: "30% off your first pickup",
    percentOff: 30,
    newCustomersOnly: true,
    active: true,
    redemptions: 0,
    createdAt: FieldValue.serverTimestamp(),
  });
  console.log("Created WELCOME30: 30% off a new customer's first pickup.");
})().catch((e) => { console.error(e); process.exit(1); });
