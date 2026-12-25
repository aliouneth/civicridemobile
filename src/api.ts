import { Platform } from "react-native";
import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

const API_PORT = 8000;

function devApiBase(): string {
  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.replace(/^[a-z]+:\/\//i, "").split(":")[0];
  if (host) return `http://${host}:${API_PORT}/api/v1`;
  return Platform.OS === "android"
    ? `http://10.0.2.2:${API_PORT}/api/v1`
    : `http://localhost:${API_PORT}/api/v1`;
}

export const API_BASE =
  process.env.EXPO_PUBLIC_API_URL ??
  (__DEV__ ? devApiBase() : "https://api.civicride.com/api/v1");

const TOKEN_KEY = "civicride_token";
const LOGIN_DAY_KEY = "civicride_login_day";
const OFFLINE_OWNER_KEY = "civicride_offline_owner";
const CACHE_PREFIX = "civicride:offline-cache:";
const OUTBOX_KEY = "civicride:offline-outbox:v1";
const MAX_OUTBOX_ITEMS = 2000;

export interface OfflineSyncState {
  offline: boolean;
  pending: number;
  failed: number;
}

interface OfflineMutation {
  id: string;
  owner: string;
  method: string;
  path: string;
  body: string;
  queuedAt: number;
  failedMessage?: string;
}

interface CachedResponse {
  savedAt: number;
  value: unknown;
}

export class OfflineQueuedError extends Error {
  readonly queued = true;

  constructor() {
    super("Saved on this device. It will sync when a network connection is available.");
    this.name = "OfflineQueuedError";
  }
}

export class NetworkUnavailableError extends Error {
  constructor() {
    super("No network connection. Reconnect and try again.");
    this.name = "NetworkUnavailableError";
  }
}

let syncState: OfflineSyncState = { offline: false, pending: 0, failed: 0 };
const syncListeners = new Set<(state: OfflineSyncState) => void>();
let flushing = false;

export function getOfflineSyncState(): OfflineSyncState {
  return { ...syncState };
}

export function subscribeOfflineSync(listener: (state: OfflineSyncState) => void): () => void {
  syncListeners.add(listener);
  return () => syncListeners.delete(listener);
}

function publishSyncState(next: Partial<OfflineSyncState>): void {
  syncState = { ...syncState, ...next };
  for (const listener of syncListeners) listener({ ...syncState });
}

function tokenFingerprint(token: string): string {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

async function ownerForToken(token: string): Promise<string> {
  return (await SecureStore.getItemAsync(OFFLINE_OWNER_KEY)) ?? tokenFingerprint(token);
}

/** Tie cached records and queued writes to a stable signed-in user ID. */
export async function setOfflineOwner(userId: number | string): Promise<void> {
  const nextOwner = String(userId);
  const previousOwner = await SecureStore.getItemAsync(OFFLINE_OWNER_KEY);
  const token = await getToken();
  const migrationSource = previousOwner ?? (token ? tokenFingerprint(token) : null);
  if (migrationSource && migrationSource !== nextOwner && !previousOwner) {
    const queue = await readOutbox();
    await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(queue.map((item) =>
      item.owner === migrationSource ? { ...item, owner: nextOwner } : item,
    )));
    const oldPrefix = `${CACHE_PREFIX}${migrationSource}:`;
    for (const key of (await AsyncStorage.getAllKeys()).filter((item) => item.startsWith(oldPrefix))) {
      const value = await AsyncStorage.getItem(key);
      if (value !== null) {
        await AsyncStorage.setItem(`${CACHE_PREFIX}${nextOwner}:${key.slice(oldPrefix.length)}`, value);
        await AsyncStorage.removeItem(key);
      }
    }
  }
  await SecureStore.setItemAsync(OFFLINE_OWNER_KEY, nextOwner);
  await updateOutboxState();
}

function cachedPath(path: string): boolean {
  const cleanPath = path.split("?")[0];
  return cleanPath === "/auth/me"
    || cleanPath.startsWith("/drivers/me/rides")
    || /^\/rides\/\d+$/.test(cleanPath)
    || cleanPath === "/tenant"
    || cleanPath === "/cancellation-reasons"
    || cleanPath === "/drivers/availability"
    || cleanPath.startsWith("/drivers/report");
}

function queueableMutation(method: string, path: string, body: BodyInit | null | undefined): boolean {
  if (typeof body !== "string") return false;
  const cleanPath = path.split("?")[0];
  return (method === "POST" && /^\/rides\/\d+\/transition$/.test(cleanPath))
    || (method === "PATCH" && /^\/drivers\/me\/rides\/\d+\/notes$/.test(cleanPath))
    || (method === "PUT" && ["/drivers/me/location", "/drivers/me/home", "/drivers/me", "/drivers/availability"].includes(cleanPath));
}

async function readOutbox(): Promise<OfflineMutation[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(OUTBOX_KEY)) ?? "[]") as OfflineMutation[];
  } catch {
    return [];
  }
}

async function updateOutboxState(offline = syncState.offline): Promise<OfflineMutation[]> {
  const queue = await readOutbox();
  const token = await getToken();
  const owner = token ? await ownerForToken(token) : null;
  const owned = owner ? queue.filter((item) => item.owner === owner) : [];
  publishSyncState({
    offline,
    pending: owned.filter((item) => !item.failedMessage).length,
    failed: owned.filter((item) => Boolean(item.failedMessage)).length,
  });
  return queue;
}

async function storeCache(path: string, owner: string, value: unknown): Promise<void> {
  if (!cachedPath(path)) return;
  const serialized = JSON.stringify({ savedAt: Date.now(), value } satisfies CachedResponse);
  if (serialized.length > 512_000) return;
  try {
    await AsyncStorage.setItem(`${CACHE_PREFIX}${owner}:${encodeURIComponent(path)}`, serialized);
  } catch {
    // Keep a successful server response successful if the optional cache is full.
  }
}

async function readCache<T>(path: string, owner: string): Promise<T | null> {
  if (!cachedPath(path)) return null;
  try {
    const serialized = await AsyncStorage.getItem(`${CACHE_PREFIX}${owner}:${encodeURIComponent(path)}`);
    if (serialized === null) return null;
    return (JSON.parse(serialized) as CachedResponse).value as T;
  } catch {
    return null;
  }
}

async function invalidateCache(owner: string): Promise<void> {
  try {
    const prefix = `${CACHE_PREFIX}${owner}:`;
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(prefix));
    if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  } catch {
    // A later successful read will refresh any cache entry that could not be removed.
  }
}

async function enqueueMutation(token: string, method: string, path: string, body: string): Promise<void> {
  const queue = await readOutbox();
  if (queue.length >= MAX_OUTBOX_ITEMS) {
    throw new Error("Offline action queue is full. Reconnect before making more changes.");
  }
  queue.push({
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`,
    owner: await ownerForToken(token),
    method,
    path,
    body,
    queuedAt: Date.now(),
  });
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(queue));
  await updateOutboxState(true);
}

async function requestRaw(path: string, token: string, method: string, body: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      ...(method === "GET" ? {} : { body }),
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Timezone": deviceTimezone(),
        Authorization: `Bearer ${token}`,
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function transitionAlreadyApplied(item: OfflineMutation, token: string): Promise<boolean> {
  const match = item.path.match(/^\/rides\/(\d+)\/transition$/);
  if (!match) return false;
  try {
    const response = await requestRaw(`/rides/${match[1]}`, token, "GET", "");
    if (!response.ok) return false;
    const ride = await response.json();
    const requested = JSON.parse(item.body) as { to_code?: string };
    return ride?.status?.code === requested.to_code;
  } catch {
    return false;
  }
}

/** Replay persisted mutations in order for the signed-in driver. */
export async function flushOfflineQueue(): Promise<void> {
  if (flushing) return;
  const token = await getToken();
  const queue = await updateOutboxState();
  if (!token) return;
  const owner = await ownerForToken(token);
  const items = queue.filter((item) => item.owner === owner && !item.failedMessage);
  if (items.length === 0) return;

  flushing = true;
  try {
    for (const item of items) {
      let response: Response;
      try {
        response = await requestRaw(item.path, token, item.method, item.body);
      } catch {
        await updateOutboxState(true);
        return;
      }

      if (response.ok || (response.status === 422 && await transitionAlreadyApplied(item, token))) {
        const remaining = (await readOutbox()).filter((queued) => queued.id !== item.id);
        await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(remaining));
        await invalidateCache(owner);
        await updateOutboxState(false);
        continue;
      }

      const responseBody = await response.json().catch(() => ({}));
      const message = responseBody?.message ?? `Sync failed (${response.status}).`;
      if (response.status >= 500 || response.status === 408 || response.status === 429) {
        await updateOutboxState(true);
        return;
      }
      const latest = await readOutbox();
      await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(latest.map((queued) =>
        queued.id === item.id ? { ...queued, failedMessage: message } : queued,
      )));
      await updateOutboxState(false);
      return;
    }
    publishSyncState({ offline: false });
  } finally {
    flushing = false;
  }
}

export async function retryFailedOfflineMutations(): Promise<void> {
  const token = await getToken();
  if (!token) return;
  const owner = await ownerForToken(token);
  const queue = await readOutbox();
  await AsyncStorage.setItem(OUTBOX_KEY, JSON.stringify(queue.map((item) =>
    item.owner === owner ? { ...item, failedMessage: undefined } : item,
  )));
  await updateOutboxState();
  await flushOfflineQueue();
}

function localDayKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function clearStoredSession(): Promise<void> {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
  await SecureStore.deleteItemAsync(LOGIN_DAY_KEY);
}

export async function getToken(): Promise<string | null> {
  const token = await SecureStore.getItemAsync(TOKEN_KEY);
  if (!token) return null;
  const loginDay = await SecureStore.getItemAsync(LOGIN_DAY_KEY);
  if (loginDay !== localDayKey()) {
    await clearStoredSession();
    return null;
  }
  return token;
}

export async function setToken(token: string | null): Promise<void> {
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
    await SecureStore.setItemAsync(LOGIN_DAY_KEY, localDayKey());
  } else {
    await clearStoredSession();
  }
}

/** The phone's own zone: "today" and "this month" follow the driver, not the server. */
export function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  body: Record<string, any>;
  constructor(status: number, body: Record<string, any>) {
    super(body?.message || `Request failed (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code;
    this.body = body;
  }
}

let safetyGateListener: (() => void) | null = null;
export function setSafetyGateListener(fn: (() => void) | null): void {
  safetyGateListener = fn;
}

/** Multipart upload with the session token (no JSON content-type header). */
export async function apiUpload<T>(path: string, form: FormData): Promise<T> {
  const token = await getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "X-Timezone": deviceTimezone(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: form,
  });
  const body = await res.json().catch(() => ({ message: res.statusText }));
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getToken();
  const method = (init?.method ?? "GET").toUpperCase();
  const owner = token ? await ownerForToken(token) : "anonymous";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Timezone": deviceTimezone(),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    publishSyncState({ offline: true });
    if (method === "GET") {
      const cached = await readCache<T>(path, owner);
      if (cached !== null) return cached;
    }
    if (token && queueableMutation(method, path, init?.body)) {
      await enqueueMutation(token, method, path, String(init?.body ?? ""));
      throw new OfflineQueuedError();
    }
    throw new NetworkUnavailableError();
  } finally {
    clearTimeout(timeout);
  }
  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }));
    if (res.status === 403 && (body?.code === "SAFETY_CHECK_REQUIRED" || body?.code === "SAFETY_DEFECTS_OPEN")) {
      safetyGateListener?.();
    }
    throw new ApiError(res.status, body);
  }
  const result = (await res.json()) as T;
  publishSyncState({ offline: false });
  if (method === "GET") {
    await storeCache(path, owner, result);
    void flushOfflineQueue();
  } else if (token) {
    await invalidateCache(owner);
    void flushOfflineQueue();
  }
  return result;
}
