import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { DEFAULT_LOCAL_WORKSPACE_ID } from "../auth/server-session";
import {
  createEmptyWorkspaceData,
  createInitialSeedData,
  type StoredLectureRecord,
  type StoredSourceAsset,
  type WorkspaceStoreData,
} from "./seed-data";

function findRepoRoot(): string {
  const cwd = process.cwd();
  if (existsSync(path.join(cwd, "pnpm-workspace.yaml"))) {
    return cwd;
  }
  const twoUp = path.resolve(cwd, "../..");
  if (existsSync(path.join(twoUp, "pnpm-workspace.yaml"))) {
    return twoUp;
  }
  return cwd;
}

export function getDataDir(): string {
  if (process.env.NOTE_KB_DATA_DIR) {
    return path.resolve(process.env.NOTE_KB_DATA_DIR);
  }
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), "note-kb-data");
  }
  return path.join(findRepoRoot(), ".data");
}

function getDbFilePath(workspaceId = DEFAULT_LOCAL_WORKSPACE_ID): string {
  if (workspaceId === DEFAULT_LOCAL_WORKSPACE_ID) {
    return path.join(getDataDir(), "workspace.json");
  }
  const safeId = workspaceId.replace(/[^a-zA-Z0-9._-]+/g, "-");
  return path.join(getDataDir(), "workspaces", `${safeId}.json`);
}

export function getLectureMediaDir(lectureId: string): string {
  const safeId = lectureId.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^\.+/, "lec-") || "lec";
  const mediaRoot = path.resolve(getDataDir(), "media");
  const target = path.resolve(mediaRoot, safeId);
  if (!target.startsWith(`${mediaRoot}${path.sep}`)) {
    throw new Error("Invalid lecture media path");
  }
  return target;
}

const writeChains = new Map<string, Promise<unknown>>();
const memoryFallbackStores = new Map<string, WorkspaceStoreData>();

function serializeWrite<T>(workspaceId: string, task: () => Promise<T>): Promise<T> {
  const prev = writeChains.get(workspaceId) ?? Promise.resolve();
  const next = prev.then(task, task);
  writeChains.set(
    workspaceId,
    next.then(
      () => undefined,
      () => undefined,
    ),
  );
  return next;
}

function buildInitialDataForWorkspace(workspaceId: string): WorkspaceStoreData {
  if (workspaceId === DEFAULT_LOCAL_WORKSPACE_ID) {
    return createInitialSeedData();
  }
  return createEmptyWorkspaceData(workspaceId);
}

export async function readStore(
  workspaceId = DEFAULT_LOCAL_WORKSPACE_ID,
): Promise<WorkspaceStoreData> {
  const dbPath = getDbFilePath(workspaceId);
  if (!existsSync(dbPath)) {
    const initial =
      memoryFallbackStores.get(dbPath) ?? buildInitialDataForWorkspace(workspaceId);
    try {
      await mkdir(path.dirname(dbPath), { recursive: true });
      await writeStoreDirect(dbPath, initial);
    } catch {
      memoryFallbackStores.set(dbPath, initial);
    }
    return initial;
  }

  const raw = await readFile(dbPath, "utf8");
  return JSON.parse(raw) as WorkspaceStoreData;
}

async function writeStoreDirect(dbPath: string, data: WorkspaceStoreData): Promise<void> {
  await mkdir(path.dirname(dbPath), { recursive: true });
  const tempPath = `${dbPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await rename(tempPath, dbPath);
}

export async function mutateStore<T>(
  mutator: (draft: WorkspaceStoreData) => T | Promise<T>,
  workspaceId = DEFAULT_LOCAL_WORKSPACE_ID,
): Promise<T> {
  return serializeWrite(workspaceId, async () => {
    const current = await readStore(workspaceId);
    const result = await mutator(current);
    const dbPath = getDbFilePath(workspaceId);
    try {
      await writeStoreDirect(dbPath, current);
    } catch {
      memoryFallbackStores.set(dbPath, current);
    }
    return result;
  });
}

export async function readLocalAuthUserStore(): Promise<{
  users: Array<{
    id: string;
    email: string;
    displayName: string;
    passwordHash: string;
    workspaceId: string;
  }>;
}> {
  const authPath = path.join(getDataDir(), "local-auth-users.json");
  if (!existsSync(authPath)) return { users: [] };
  const raw = await readFile(authPath, "utf8");
  return JSON.parse(raw);
}

export async function writeLocalAuthUserStore(data: {
  users: Array<{
    id: string;
    email: string;
    displayName: string;
    passwordHash: string;
    workspaceId: string;
  }>;
}): Promise<void> {
  const authPath = path.join(getDataDir(), "local-auth-users.json");
  await mkdir(path.dirname(authPath), { recursive: true });
  const tempPath = `${authPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, JSON.stringify(data, null, 2), "utf8");
  await rename(tempPath, authPath);
}

export async function saveLocalMediaAsset(params: {
  lectureId: string;
  assetId: string;
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  sha256: string;
}): Promise<StoredSourceAsset> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]+/g, "-");
  const mediaDir = getLectureMediaDir(params.lectureId);
  await mkdir(mediaDir, { recursive: true });
  const filePath = path.join(mediaDir, `${params.assetId}-${safeName}`);
  await writeFile(filePath, params.bytes);

  const lower = safeName.toLowerCase();
  const kind: StoredSourceAsset["kind"] =
    params.mimeType.startsWith("video/")
      ? "video"
      : params.mimeType.startsWith("audio/") ||
          /\.(opus|ogg|mp3|wav|m4a|webm|aac|flac)$/.test(lower)
        ? "audio"
        : /\.(vtt|srt|txt|md)$/.test(lower) || params.mimeType.startsWith("text/")
          ? "transcript"
          : "document";

  const textContent =
    kind === "transcript" ? Buffer.from(params.bytes).toString("utf8") : null;

  const publicUrl =
    kind === "audio" || kind === "video"
      ? `/api/v1/lectures/${params.lectureId}/audio?assetId=${params.assetId}`
      : null;

  return {
    id: params.assetId,
    lectureId: params.lectureId,
    kind,
    fileName: params.fileName,
    mimeType: params.mimeType || "application/octet-stream",
    byteSize: params.bytes.byteLength,
    sha256: params.sha256,
    localFilePath: filePath,
    publicUrl,
    ...(textContent !== null ? { textContent } : {}),
    createdAt: new Date().toISOString(),
  };
}

export async function removeLectureMediaDir(lectureId: string): Promise<void> {
  const dir = getLectureMediaDir(lectureId);
  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true });
  }
}

export function toLectureSummary(record: StoredLectureRecord) {
  return {
    id: record.id,
    courseId: record.courseId,
    title: record.title,
    occurredAt: record.occurredAt,
    durationMs: Math.max(1, record.durationMs),
    status: record.status,
    processingProgress: record.processingProgress,
    professorLabel: record.professorLabel,
    professorConfidence: record.professorConfidence,
    topicLabels: record.topicLabels,
    audioUrl: record.audioUrl ?? null,
    transcriptSegmentCount: record.transcriptSegmentCount ?? 0,
  };
}
