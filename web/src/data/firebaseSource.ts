import { initializeApp, type FirebaseApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import {
  createUserWithEmailAndPassword, deleteUser, EmailAuthProvider, getAuth, reauthenticateWithCredential, onAuthStateChanged, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile as updateAuthProfile,
} from "firebase/auth";
import {
  addDoc, Bytes, collection, doc, getDoc, getDocs, getFirestore, onSnapshot, orderBy, query, setDoc, updateDoc, where, documentId,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import { checkCommunity, deleteBlockedMessage, slugFor, UPCOMING_STATUSES } from "./communities";
import { easternNow } from "./rules";
import { buildCustomerList } from "./customers";
import { pushStatus, turnOffPush, turnOnPush } from "./push";
import type { DiscountCode, RepeatPlan, Review } from "./types";
import type { DataSource, NearbyResult, PropertyInput, SignUpInput } from "./source";
import type { Booking, BookingStatus, NightTotals, Property, RefundRequest, SupportCategory, SupportRequest, SupportStatus } from "./types";

function initFirebase(): FirebaseApp {
  const env = import.meta.env;
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
    // Needed for phone notifications. It's the project number (the middle part of the app ID).
    messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID ?? String(env.VITE_FIREBASE_APP_ID ?? "").split(":")[1],
  });
  if (env.VITE_APPCHECK_SITE_KEY) {
    initializeAppCheck(app, { provider: new ReCaptchaEnterpriseProvider(env.VITE_APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true });
  }
  return app;
}

const byNewest = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);

export function createFirebaseSource(): DataSource {
  const app = initFirebase();
  const auth = getAuth(app);
  const db = getFirestore(app);
  const fns = getFunctions(app, "us-east1");
  const call = async <T = unknown>(name: string, data: unknown): Promise<T> => (await httpsCallable(fns, name)(data)).data as T;
  const uid = () => {
    const u = auth.currentUser;
    if (!u) throw new Error("Sign in to continue.");
    return u.uid;
  };

  return {
    mode: "live",

    onSession(cb) {
      let unsubUser: (() => void) | null = null;
      const unsubAuth = onAuthStateChanged(auth, async (u) => {
        unsubUser?.();
        unsubUser = null;
        if (!u) return cb(null);
        const token = await u.getIdTokenResult();
        unsubUser = onSnapshot(doc(db, "users", u.uid), (snap) => {
          const d = snap.data() ?? {};
          cb({
            uid: u.uid,
            email: u.email ?? d.email ?? "",
            name: d.name ?? u.displayName ?? "",
            phone: d.phone,
            isOwner: token.claims.owner === true,
            registrationTermsVersion: d.registrationTerms?.version,
            defaults: {
              propertyId: d.defaultPropertyId, buildingLabel: d.defaultBuildingLabel, unitLabel: d.defaultUnitLabel, instructions: d.defaultInstructions,
            },
            emailPrefs: {
              bookingConfirmations: d.emailPrefs?.bookingConfirmations !== false,
              pickupPhotos: d.emailPrefs?.pickupPhotos !== false,
              promotions: d.emailPrefs?.promotions === true,
              nearbyTexts: d.emailPrefs?.nearbyTexts === true,
            },
          });
        });
      });
      return () => {
        unsubUser?.();
        unsubAuth();
      };
    },

    async signIn(email, password) {
      await signInWithEmailAndPassword(auth, email, password);
    },

    async signUp(input: SignUpInput) {
      const cred = await createUserWithEmailAndPassword(auth, input.email, input.password);
      await updateAuthProfile(cred.user, { displayName: input.name });
      await setDoc(doc(db, "users", cred.user.uid), { name: input.name, email: input.email, phone: input.phone });
      // Terms acceptance is recorded by the server, with its own timestamp.
      await call("acceptTerms", { version: input.acceptedTermsVersion, ageConfirmed: input.ageConfirmed, privacyVersion: input.privacyVersion });
    },

    async signOut() {
      await signOut(auth);
    },

    async sendPasswordReset(email) {
      await sendPasswordResetEmail(auth, email);
    },

    async acceptRegistrationTerms(version, ageConfirmed) {
      await call("acceptTerms", { version, ageConfirmed });
    },

    async deleteAccount(password: string) {
      const u = auth.currentUser;
      if (!u?.email) throw new Error("Sign in again to delete your account.");
      try {
        await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
      } catch {
        throw new Error("That password isn't right. Try again.");
      }
      await call("deleteMyAccount", { confirm: "DELETE" });
      await deleteUser(u);
    },

    async updateProfile(patch) {
      const data: Record<string, unknown> = {};
      if (patch.name !== undefined) data.name = patch.name;
      if (patch.phone !== undefined) data.phone = patch.phone;
      if (patch.defaults) {
        data.defaultPropertyId = patch.defaults.propertyId ?? "";
        data.defaultBuildingLabel = patch.defaults.buildingLabel ?? "";
        data.defaultUnitLabel = patch.defaults.unitLabel ?? "";
        data.defaultInstructions = patch.defaults.instructions ?? "";
      }
      if (patch.emailPrefs) {
        data.emailPrefs = {
          bookingConfirmations: patch.emailPrefs.bookingConfirmations,
          pickupPhotos: patch.emailPrefs.pickupPhotos,
          promotions: patch.emailPrefs.promotions,
          promotionsUpdatedAt: new Date().toISOString(),
          nearbyTexts: patch.emailPrefs.nearbyTexts,
          nearbyTextsUpdatedAt: new Date().toISOString(),
        };
      }
      await setDoc(doc(db, "users", uid()), data, { merge: true });
    },

    async previewDiscount(code: string, bagCount: number, boxes?: boolean, moveOut?: boolean) {
      return (await call("previewDiscountCode", { code, bagCount, boxes: !!boxes, moveOut: !!moveOut })) as import("../payments/api").DiscountPreview;
    },
    async ownerListDiscounts() {
      const snap = await getDocs(collection(db, "discountCodes"));
      return snap.docs.map((d) => ({ ...(d.data() as DiscountCode), code: d.id })).sort((a, b) => a.code.localeCompare(b.code));
    },
    async ownerSaveDiscount(d: DiscountCode) {
      const clean = Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== ""));
      await setDoc(doc(db, "discountCodes", d.code), clean);
    },
    pushStatus: () => pushStatus(),
    async enablePush() {
      const token = await turnOnPush();
      await call("savePushToken", { token, userAgent: navigator.userAgent });
    },
    async disablePush() {
      const token = await turnOffPush();
      if (token) await call("removePushToken", { token }).catch(() => undefined);
    },
    ownerAnnounceNearby: (propertyId: string) => call("ownerAnnounceNearby", { propertyId }) as Promise<NearbyResult>,

    async ownerListCustomers() {
      const [users, bookings, props] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(collection(db, "bookings")),
        getDocs(collection(db, "properties")),
      ]);
      const names = Object.fromEntries(props.docs.map((d) => [d.id, String(d.get("name") ?? "")]));
      return buildCustomerList(
        users.docs.map((d) => ({ uid: d.id, ...d.data() })),
        bookings.docs.map((d) => d.data() as Booking),
        names,
        [uid()],
      );
    },

    async ownerListProperties() {
      const snap = await getDocs(collection(db, "properties"));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Property).sort((a, b) => a.name.localeCompare(b.name));
    },

    async ownerSaveProperty(p: PropertyInput) {
      const problem = checkCommunity(p.name, p.placementStartMinutes, p.address);
      if (problem) throw new Error(problem);
      const fields = { name: p.name.trim(), address: (p.address ?? "").trim(), placementStartMinutes: p.placementStartMinutes, enabled: p.enabled, approved: true };
      if (p.id) {
        await updateDoc(doc(db, "properties", p.id), fields);
        return p.id;
      }
      const base = slugFor(p.name);
      for (let i = 1; i < 50; i++) {
        const id = i === 1 ? base : `${base}-${i}`;
        const ref = doc(db, "properties", id);
        if ((await getDoc(ref)).exists()) continue;
        await setDoc(ref, { ...fields, buildings: [] });
        return id;
      }
      throw new Error("Couldn't add that community. Try a slightly different name.");
    },

    async countVisit(source, returning) { await call("countVisit", { source, returning }); },
    async ownerUndoVisit(date, source, returning) { await call("ownerUndoVisit", { date, source, returning }); },
    async ownerVisits(days) { return (await call<{ days: import("./types").VisitDay[] }>("ownerGetVisits", { days })).days; },

    async ownerGetPropertyContact(id) {
      const s = await getDoc(doc(db, "propertyContacts", id));
      return s.exists() ? { name: s.get("managerName") ?? undefined, email: s.get("managerEmail") ?? undefined } : null;
    },
    async ownerSavePropertyContact(id, c) {
      const email = (c.email ?? "").trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email for the property manager.");
      await setDoc(doc(db, "propertyContacts", id), { managerName: (c.name ?? "").trim(), managerEmail: email, updatedAt: new Date().toISOString() }, { merge: true });
    },
    async ownerPropertyReport(propertyId, month) {
      return call<import("./propertyReport").PropertyReportResult>("ownerGetPropertyReport", { propertyId, month });
    },
    async ownerSendPropertyReport(propertyId, month) {
      return call<{ sentTo: string; sentAt: string }>("ownerSendPropertyReport", { propertyId, month });
    },

    watchFeatures(cb) {
      return onSnapshot(
        doc(db, "settings", "features"),
        (s) => cb({ repeatPickups: s.get("repeatPickups") === true }),
        () => cb({ repeatPickups: false }),
      );
    },
    async ownerSetFeature(name, on) {
      await setDoc(doc(db, "settings", "features"), { [name]: on, updatedAt: new Date().toISOString() }, { merge: true });
    },
    watchMyRepeatPlan(cb) {
      const uid = auth.currentUser?.uid;
      if (!uid) { cb(null); return () => {}; }
      return onSnapshot(doc(db, "repeatPlans", uid), (s) => cb(s.exists() ? (s.data() as RepeatPlan) : null), () => cb(null));
    },
    watchRepeatPlans(cb) {
      return onSnapshot(collection(db, "repeatPlans"), (q) => cb(q.docs.map((d) => d.data() as RepeatPlan)), () => cb([]));
    },
    async repeatStartSetup() { return call<{ clientSecret: string }>("repeatStartSetup", {}); },
    async repeatSave(input) { await call("repeatSave", input); },
    async repeatPause() { await call("repeatPause", {}); },
    async repeatResume() { await call("repeatResume", {}); },
    async repeatStop() { await call("repeatStop", {}); },
    async repeatSkip(date, skip) { await call("repeatSkip", { date, skip }); },
    async repeatHold(from, to) { await call("repeatHold", { from, to }); },
    async repeatRemoveHold(from, to) { await call("repeatRemoveHold", { from, to }); },

    watchClosedNights(cb) {
      return onSnapshot(
        doc(db, "settings", "closedNights"),
        (s) => cb((s.get("nights") as Record<string, string> | undefined) ?? {}),
        () => cb({}),
      );
    },

    async ownerSetClosedNight(date: string, reason: string | null) {
      const ref = doc(db, "settings", "closedNights");
      const snap = await getDoc(ref);
      const today = easternNow().date;
      const nights: Record<string, string> = {};
      // Past nights are dropped as they go by, so the list stays short.
      for (const [d, r] of Object.entries((snap.get("nights") as Record<string, string> | undefined) ?? {})) if (d >= today) nights[d] = r;
      if (reason === null) delete nights[date];
      else nights[date] = reason.trim().slice(0, 40) || "Closed";
      await setDoc(ref, { nights, updatedAt: new Date().toISOString() });
    },

    async ownerDeleteProperty(id: string) {
      const ref = doc(db, "properties", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return;
      const today = easternNow().date;
      const q = await getDocs(query(collection(db, "bookings"), where("propertyId", "==", id), where("status", "in", UPCOMING_STATUSES)));
      const upcoming = q.docs.filter((d) => String(d.get("serviceDate")) >= today).length;
      if (upcoming) throw new Error(deleteBlockedMessage(String(snap.get("name")), upcoming));
      // Kept as a hidden record so past bookings and reports still show the name.
      await updateDoc(ref, { deleted: true, enabled: false, deletedAt: new Date().toISOString() });
    },

    async listProperties() {
      const snap = await getDocs(query(collection(db, "properties"), where("enabled", "==", true), where("approved", "==", true)));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Property).filter((p) => p.approved).sort((a, b) => a.name.localeCompare(b.name));
    },

    async nightTotals(dates) {
      const out: Record<string, NightTotals> = {};
      for (let i = 0; i < dates.length; i += 30) {
        const snap = await getDocs(query(collection(db, "nights"), where(documentId(), "in", dates.slice(i, i + 30))));
        snap.docs.forEach((d) => (out[d.id] = { stops: d.get("stops") ?? 0, bags: d.get("bags") ?? 0 }));
      }
      return out;
    },

    watchMyBookings(cb) {
      return onSnapshot(query(collection(db, "bookings"), where("uid", "==", uid()), orderBy("serviceDate", "desc")), (s) =>
        cb(s.docs.map((d) => d.data() as Booking)),
      );
    },

    watchBooking(id, cb) {
      return onSnapshot(doc(db, "bookings", id), (s) => cb(s.exists() ? (s.data() as Booking) : null), () => cb(null));
    },

    async getBooking(id) {
      const s = await getDoc(doc(db, "bookings", id));
      return s.exists() ? (s.data() as Booking) : null;
    },

    cancelBooking: (id) => call("cancelMyBooking", { bookingId: id }),
    async rescheduleBooking(id: string, serviceDate: string) {
      await call("rescheduleMyPickup", { bookingId: id, serviceDate });
    },
    requestRefund: async (bookingId, reason) => {
      await call("requestRefund", { bookingId, reason });
    },

    watchMyRefundRequests(cb) {
      return onSnapshot(query(collection(db, "refundRequests"), where("uid", "==", uid())), (s) => cb(s.docs.map((d) => d.data() as RefundRequest).sort(byNewest)));
    },

    async createSupportRequest(input: { bookingId?: string; category: SupportCategory; message: string }) {
      const u = auth.currentUser!;
      const ref = await addDoc(collection(db, "supportRequests"), {
        uid: u.uid,
        ...(input.bookingId ? { bookingId: input.bookingId } : {}),
        category: input.category,
        message: input.message.trim(),
        contactName: u.displayName ?? "",
        contactEmail: u.email ?? "",
        status: "open",
        createdAt: new Date().toISOString(),
      });
      return ref.id;
    },

    watchMySupport(cb) {
      return onSnapshot(query(collection(db, "supportRequests"), where("uid", "==", uid())), (s) =>
        cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as SupportRequest).sort(byNewest)),
      );
    },

    watchRange(from, to, cb) {
      const q = query(collection(db, "bookings"), where("serviceDate", ">=", from), where("serviceDate", "<=", to));
      return onSnapshot(q, (s) => cb(s.docs.map((d) => d.data() as Booking)));
    },

    watchNight(date, cb) {
      return onSnapshot(query(collection(db, "bookings"), where("serviceDate", "==", date)), (s) => cb(s.docs.map((d) => d.data() as Booking)));
    },

    async ownerCompleteWithPhoto(bookingId: string, photo: string) {
      await call("ownerSetStatus", { bookingId, status: "completed", photo });
    },

    async getPickupPhoto(bookingId: string) {
      const s = await getDoc(doc(db, "pickupPhotos", bookingId));
      const bytes = s.exists() ? (s.get("jpeg") as Bytes | undefined) : undefined;
      return bytes ? `data:image/jpeg;base64,${bytes.toBase64()}` : null;
    },

    async ownerSetStatus(bookingId: string, status: BookingStatus, note?: string) {
      await call("ownerSetStatus", { bookingId, status, note });
    },

    async ownerCancel(bookingId: string, refund: boolean) {
      await call("ownerSetStatus", { bookingId, status: "canceled", refund });
    },

    watchCanceledAndRefunded(cb) {
      let canceled: Booking[] = [];
      let refunded: Booking[] = [];
      let ready = 0;
      const emit = () => {
        if (ready < 2) return;
        const byId = new Map([...canceled, ...refunded].map((b) => [b.id, b]));
        cb([...byId.values()]);
      };
      const a = onSnapshot(query(collection(db, "bookings"), where("status", "==", "canceled")), (s) => {
        canceled = s.docs.map((d) => d.data() as Booking);
        if (ready < 2) ready++;
        emit();
      });
      const b = onSnapshot(query(collection(db, "bookings"), where("refundState", "in", ["partial", "full", "pending"])), (s) => {
        refunded = s.docs.map((d) => d.data() as Booking);
        if (ready < 2) ready++;
        emit();
      });
      return () => { a(); b(); };
    },

    async ownerStartNight(date) {
      return (await call<{ started: number }>("ownerStartNight", { serviceDate: date })).started;
    },

    watchRefundQueue(cb) {
      return onSnapshot(collection(db, "refundRequests"), (s) =>
        cb(s.docs.map((d) => d.data() as RefundRequest).sort(byNewest)),
      );
    },

    async ownerReviewRefund(id, decision, amountCents, note) {
      await call("ownerReviewRefund", { refundRequestId: id, decision, amountCents, note });
    },

    async ownerRefund(bookingId, reason, amountCents) {
      await call("ownerIssueRefund", { bookingId, reason, amountCents });
    },

    watchSupportQueue(cb) {
      return onSnapshot(query(collection(db, "supportRequests"), orderBy("createdAt", "desc")), (s) =>
        cb(s.docs.map((d) => ({ id: d.id, ...d.data() }) as SupportRequest)),
      );
    },

    async listPublicReviews() {
      const snap = await getDocs(query(collection(db, "reviews"), where("status", "==", "approved")));
      return snap.docs.map((d) => d.data() as Review).sort((a: Review, b: Review) => b.createdAt.localeCompare(a.createdAt));
    },

    watchMyReviews(cb) {
      return onSnapshot(query(collection(db, "reviews"), where("uid", "==", uid())), (s) => cb(s.docs.map((d) => d.data() as Review)));
    },

    async submitReview(bookingId, rating, comment) {
      await call("reviewMyPickup", { bookingId: bookingId ?? "", rating, comment });
    },

    watchReviews(cb) {
      return onSnapshot(collection(db, "reviews"), (s) => cb(s.docs.map((d) => d.data() as Review).sort((a: Review, b: Review) => b.createdAt.localeCompare(a.createdAt))));
    },

    async ownerSetReview(bookingId, status) {
      await call("ownerSetReview", { bookingId, status });
    },

    async ownerUpdateSupport(id: string, status: SupportStatus, note?: string) {
      await updateDoc(doc(db, "supportRequests", id), { status, ...(note !== undefined ? { ownerNote: note } : {}), updatedAt: new Date().toISOString() });
    },
  };
}
