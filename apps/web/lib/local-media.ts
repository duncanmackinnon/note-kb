import type { AudioClipManifest } from "@note-kb/contracts";

const databaseName = "note-tool-local-media";
const storeName = "clip-manifests";
const clipsDirectoryName = "clips";

export async function localizeClipAsset(clip: AudioClipManifest): Promise<boolean> {
  let localObjectKey = clip.localObjectKey;
  if (clip.cloudUrl && supportsPrivateFileSystem()) {
    const response = await fetch(clip.cloudUrl);
    if (!response.ok) throw new Error(`Clip download failed with ${response.status}`);
    const blob = await response.blob();
    await verifyChecksum(blob, clip.checksum);
    localObjectKey = await writeClipFile(clip.id, blob);
  }
  await persistClipManifest({ ...clip, localObjectKey });
  return Boolean(localObjectKey);
}

export async function resolveClipUrl(clip: AudioClipManifest): Promise<string | null> {
  const manifest = await getClipManifest(clip.id);
  if (manifest?.localObjectKey && supportsPrivateFileSystem()) {
    const root = await getPrivateRoot();
    const clips = await root.getDirectoryHandle(clipsDirectoryName);
    const fileHandle = await clips.getFileHandle(fileNameForClip(clip.id));
    return URL.createObjectURL(await fileHandle.getFile());
  }
  return clip.cloudUrl;
}

async function persistClipManifest(clip: AudioClipManifest): Promise<void> {
  if (!("indexedDB" in globalThis)) return;
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readwrite");
    transaction.objectStore(storeName).put({
      ...clip,
      localizedAt: new Date().toISOString(),
    });
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}

export async function listLocalClipIds(): Promise<string[]> {
  if (!("indexedDB" in globalThis)) return [];
  const database = await openDatabase();
  const result = await new Promise<string[]>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).getAllKeys();
    request.onsuccess = () => resolve(request.result.map(String));
    request.onerror = () => reject(request.error);
  });
  database.close();
  return result;
}

async function getClipManifest(clipId: string): Promise<AudioClipManifest | null> {
  if (!("indexedDB" in globalThis)) return null;
  const database = await openDatabase();
  const result = await new Promise<AudioClipManifest | null>((resolve, reject) => {
    const transaction = database.transaction(storeName, "readonly");
    const request = transaction.objectStore(storeName).get(clipId);
    request.onsuccess = () =>
      resolve((request.result as AudioClipManifest | undefined) ?? null);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return result;
}

function supportsPrivateFileSystem(): boolean {
  return (
    "storage" in navigator &&
    typeof (navigator.storage as StorageManagerWithDirectory).getDirectory === "function"
  );
}

type StorageManagerWithDirectory = StorageManager & {
  getDirectory: () => Promise<FileSystemDirectoryHandle>;
};

async function getPrivateRoot(): Promise<FileSystemDirectoryHandle> {
  return (navigator.storage as StorageManagerWithDirectory).getDirectory();
}

async function writeClipFile(clipId: string, blob: Blob): Promise<string> {
  const root = await getPrivateRoot();
  const clips = await root.getDirectoryHandle(clipsDirectoryName, { create: true });
  const fileName = fileNameForClip(clipId);
  const fileHandle = await clips.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(blob);
  await writable.close();
  return `${clipsDirectoryName}/${fileName}`;
}

function fileNameForClip(clipId: string): string {
  return `${clipId.replace(/[^a-zA-Z0-9_-]/g, "_")}.bin`;
}

async function verifyChecksum(blob: Blob, expected: string): Promise<void> {
  const expectedHex = expected.startsWith("sha256:") ? expected.slice(7) : "";
  if (!/^[a-f0-9]{64}$/i.test(expectedHex)) return;
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest))
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  if (actual.toLowerCase() !== expectedHex.toLowerCase()) {
    throw new Error("Clip checksum verification failed");
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(storeName)) {
        request.result.createObjectStore(storeName, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
