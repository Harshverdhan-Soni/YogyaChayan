/**
 * folderAccess.js — File System Access API helpers for YogyaChayan.
 *
 * Lets the employer connect their local YogyaChayan working folder once, so the
 * candidate board can re-read `candidates_tracker.xlsx` after a Cowork sourcing
 * run without a manual file picker each time.
 *
 * Chromium-only (Chrome / Edge / Brave). Everything degrades to the plain
 * <input type="file"> import path when FS_OK is false.
 */

export const FS_OK = typeof window !== "undefined" && "showDirectoryPicker" in window;

const DB = "yogyachayan_fs";
const STORE = "handles";
const KEY = "workspace";

// ── IndexedDB handle persistence ─────────────────────────────────────────────

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveHandle(handle) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(handle, KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch (e) { console.warn("[fs.saveHandle]", e); }
}

export async function loadHandle() {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}

export async function clearHandle() {
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(KEY);
      tx.oncomplete = resolve;
    });
  } catch { /* ignore */ }
}

// ── Permissions & picking ────────────────────────────────────────────────────

export async function ensurePermission(handle, mode = "readwrite") {
  if (!handle?.queryPermission) return false;
  const opts = { mode };
  if ((await handle.queryPermission(opts)) === "granted") return true;
  return (await handle.requestPermission(opts)) === "granted";
}

export async function pickFolder() {
  if (!FS_OK) return null;
  try {
    const handle = await window.showDirectoryPicker({ mode: "readwrite" });
    await saveHandle(handle);
    return handle;
  } catch {
    return null; // user cancelled
  }
}

// ── Reading the candidates tracker ───────────────────────────────────────────

/**
 * Read candidates_tracker.xlsx (or whatever active_req.json points at) from the
 * connected folder and return it as an ArrayBuffer for SheetJS.
 */
export async function readTrackerBuffer(handle, filename = "candidates_tracker.xlsx") {
  if (!handle) return null;
  try {
    const fh = await handle.getFileHandle(filename);
    const file = await fh.getFile();
    return await file.arrayBuffer();
  } catch {
    return null;
  }
}

/** Read active_req.json to discover which tracker file the scripts are using. */
export async function readActiveReq(handle) {
  if (!handle) return null;
  try {
    const fh = await handle.getFileHandle("active_req.json");
    const file = await fh.getFile();
    return JSON.parse(await file.text());
  } catch {
    return null;
  }
}

/** Write a text file (e.g. company_profile.md) into the connected folder. */
export async function writeTextFile(handle, name, text) {
  if (!handle) return false;
  try {
    const fh = await handle.getFileHandle(name, { create: true });
    const w = await fh.createWritable();
    await w.write(text);
    await w.close();
    return true;
  } catch (e) {
    console.warn("[fs.writeTextFile]", e);
    return false;
  }
}

export const slugify = (s) =>
  String(s || "").trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
