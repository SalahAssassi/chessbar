/**
 * Notifications push du navigateur (Firebase Cloud Messaging).
 * Actif seulement si les clés Firebase publiques sont renseignées (NEXT_PUBLIC_FIREBASE_*).
 * Le SDK n'est chargé qu'au moment où le joueur active les notifications.
 */

import { api } from "@/lib/api";

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
};
const VAPID_KEY = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY ?? "";
const WORKER = "/push-sw.js";
const STORAGE_KEY = "chessbar-push-token";

export type PushState = "unavailable" | "unsupported" | "denied" | "enabled" | "disabled";

export class PushError extends Error {}

export function pushConfigured(): boolean {
  return Boolean(
    config.apiKey && config.projectId && config.messagingSenderId && config.appId && VAPID_KEY,
  );
}

function storedToken(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(STORAGE_KEY, token);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // stockage indisponible (navigation privée) : rien de grave
  }
}

async function messaging() {
  const [{ initializeApp, getApps }, messagingModule] = await Promise.all([
    import("@firebase/app"),
    import("@firebase/messaging"),
  ]);
  if (!(await messagingModule.isSupported())) return null;
  const app = getApps()[0] ?? initializeApp(config);
  return { module: messagingModule, instance: messagingModule.getMessaging(app) };
}

/** État actuel, pour l'affichage du bouton. */
export async function pushState(): Promise<PushState> {
  if (!pushConfigured()) return "unavailable";
  if (
    typeof window === "undefined" ||
    !("Notification" in window) ||
    !("serviceWorker" in navigator)
  ) {
    return "unsupported";
  }
  if (!(await messaging())) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  return Notification.permission === "granted" && storedToken() ? "enabled" : "disabled";
}

/** Demande la permission, récupère le jeton FCM et l'enregistre côté API. */
export async function enablePush(): Promise<void> {
  const fcm = await messaging();
  if (!fcm) throw new PushError("Ton navigateur ne prend pas en charge les notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new PushError("Notifications refusées : tu peux les autoriser dans ton navigateur.");
  }
  const registration = await navigator.serviceWorker.register(WORKER);
  const token = await fcm.module.getToken(fcm.instance, {
    vapidKey: VAPID_KEY,
    serviceWorkerRegistration: registration,
  });
  if (!token) throw new PushError("Impossible d'activer les notifications. Réessaie.");
  await api("notifications/devices", { method: "POST", json: { token, platform: "web" } });
  storeToken(token);
}

/** Oublie ce navigateur côté API et côté Firebase. */
export async function disablePush(): Promise<void> {
  const token = storedToken();
  if (token) {
    await api("notifications/devices", { method: "DELETE", json: { token } });
  }
  const fcm = await messaging();
  if (fcm) await fcm.module.deleteToken(fcm.instance).catch(() => false);
  storeToken(null);
}
