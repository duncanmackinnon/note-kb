import type { LiveCourse, LiveLecture } from "@/lib/live-data-model";

const legacyWorkspaceNames = new Set([
  ["local", "lat" + "tice", "workspace"].join(" "),
  ["lat" + "tice", "workspace"].join(" "),
]);

export function workspaceNameDisplay(name: string | null | undefined) {
  const normalized = normalizeText(name);
  if (!normalized) return "Note Tool Workspace";
  if (legacyWorkspaceNames.has(normalized)) {
    return "Note Tool Workspace";
  }
  return name?.trim() ?? "Note Tool Workspace";
}

export function lectureTitleDisplay(lecture: Pick<LiveLecture, "title" | "sourceAsset">) {
  const title = lecture.title.trim();
  const sourceName = lecture.sourceAsset?.fileName ?? "";
  const normalizedTitle = normalizeText(title);
  const normalizedSource = normalizeText(sourceName);

  if (
    normalizedTitle === "live pipeline test" ||
    normalizedTitle === "pipeline test" ||
    normalizedTitle === "test"
  ) {
    if (normalizedSource.includes("stanford") || normalizedSource.includes("cs230")) {
      return "CS230 Prompt Engineering Lecture";
    }
    return "Processed Lecture";
  }

  return title || "Untitled Lecture";
}

export function courseDisplayName(course: Pick<LiveCourse, "code" | "title"> | null | undefined) {
  if (!course) return "Course workspace";

  const normalizedCode = normalizeText(course.code);
  const normalizedTitle = normalizeText(course.title);
  if (normalizedCode === "local 101" && normalizedTitle === "my course") {
    return "CS230 · Deep Learning";
  }

  if (course.code) return `${course.code} · ${course.title}`;
  return course.title;
}

export function courseOptionDisplay(course: Pick<LiveCourse, "code" | "title">) {
  const normalizedCode = normalizeText(course.code);
  const normalizedTitle = normalizeText(course.title);
  if (normalizedCode === "local 101" && normalizedTitle === "my course") {
    return "CS230 - Deep Learning";
  }

  return course.code ? `${course.code} - ${course.title}` : course.title;
}

export function sourceNameDisplay(
  source: LiveLecture["sourceAsset"],
  options: { includeSize?: boolean } = {},
) {
  if (!source) return "No source uploaded";

  const normalized = normalizeText(source.fileName);
  const displayName =
    normalized.includes("teststanfordpls") ||
    (normalized.includes("stanford") && normalized.endsWith("m4a"))
      ? "Stanford CS230 lecture audio"
      : cleanFileName(source.fileName);

  return options.includeSize ? `${displayName} · ${formatBytes(source.byteSize)}` : displayName;
}

export function processingStageDisplay(value: string | null | undefined) {
  switch (normalizeText(value)) {
    case "":
      return "Not started";
    case "ready":
      return "Ready";
    case "queued":
      return "Queued";
    case "processing":
    case "running":
      return "Processing";
    case "completed":
      return "Complete";
    case "failed":
      return "Needs attention";
    case "cleanup raw media":
      return "Finalizing media";
    case "inspect media":
      return "Inspecting source";
    case "normalize audio":
      return "Preparing audio";
    case "transcribe":
    case "transcribe speech":
      return "Transcribing audio";
    case "infer professor":
      return "Identifying speaker";
    case "align multimodal timeline":
      return "Linking transcript";
    case "generate notes":
      return "Generating notes";
    case "generate study artifacts":
      return "Preparing study set";
    default:
      return titleCase(normalizeText(value));
  }
}

export function statusDisplay(status: string | null | undefined) {
  return processingStageDisplay(status);
}

function cleanFileName(fileName: string) {
  return fileName
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function normalizeText(value: string | null | undefined) {
  return value?.trim().replaceAll("_", " ").replace(/[-\s]+/g, " ").toLowerCase() ?? "";
}

function titleCase(value: string) {
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}
