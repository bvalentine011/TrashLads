/**
 * Web push for "I'm in the area" alerts, through Firebase Cloud Messaging.
 * Works in Chrome/Edge/Firefox on Android and computers. On iPhone and iPad it only works after
 * the customer adds Trash Lads to their Home Screen (iOS 16.4+).
 */
import { getApp } from "firebase/app";
import { deleteToken, getMessaging, getToken, isSupported } from "firebase/messaging";

export type PushStatus = "on" | "off" | "blocked" | "ios-install" | "unsupported" | "not-ready";

const VAPID = import.meta.env.VITE_FCM_VAPID_KEY as string | undefined;
const KEY = "tl-push-token";

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

function saved(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export async function pushStatus(): Promise<PushStatus> {
  if (isIos() && !isStandalone()) return "ios-install";
  if (!("serviceWorker" in navigator) || !("Notification" in window) || !(await isSupported().catch(() => false))) return "unsupported";
  if (!VAPID) return "not-ready";
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && saved() ? "on" : "off";
}

/** Asks permission, registers this device, and returns its token for the server. */
export async function turnOnPush(): Promise<string> {
  if (!VAPID) throw new Error("Notifications aren't set up yet. Try again later.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Notifications are blocked. Turn them on for trashlads.com in your browser or phone settings, then try again.");
  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  await navigator.serviceWorker.ready;
  const token = await getToken(getMessaging(getApp()), { vapidKey: VAPID, serviceWorkerRegistration: registration });
  if (!token) throw new Error("This device couldn't be registered for notifications.");
  try { localStorage.setItem(KEY, token); } catch { /* storage unavailable */ }
  return token;
}

/** Unregisters this device; returns the old token so the server can forget it. */
export async function turnOffPush(): Promise<string | null> {
  const token = saved();
  try { await deleteToken(getMessaging(getApp())); } catch { /* already gone */ }
  try { localStorage.removeItem(KEY); } catch { /* storage unavailable */ }
  return token;
}
