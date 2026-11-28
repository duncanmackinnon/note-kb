const VERCEL_BLOB_HOST_RE = /^[a-z0-9-]+\.(?:public\.)?blob\.vercel-storage\.com$/i;
const BLOB_TOKEN_STORE_ID_RE = /^vercel_blob_rw_([a-z0-9]+)_/i;

function isSafePathIdentifier(value: string): boolean {
  return Boolean(value) && !value.includes("/") && !value.includes("\\") && !value.includes("..");
}

export function isTrustedWorkspaceBlobUrl(
  urlStr: string | null | undefined,
  workspaceId: string,
  lectureId?: string,
): boolean {
  if (!urlStr || typeof urlStr !== "string") return false;
  if (!isSafePathIdentifier(workspaceId)) return false;
  if (lectureId !== undefined && !isSafePathIdentifier(lectureId)) return false;

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password || parsed.port) return false;
  if (!VERCEL_BLOB_HOST_RE.test(parsed.hostname)) return false;

  const tokenMatch = process.env.BLOB_READ_WRITE_TOKEN?.trim().match(BLOB_TOKEN_STORE_ID_RE);
  if (tokenMatch?.[1]) {
    const expectedPrefix = `${tokenMatch[1].toLowerCase()}.`;
    if (!parsed.hostname.toLowerCase().startsWith(expectedPrefix)) {
      return false;
    }
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }

  if (decodedPath.includes("\\") || decodedPath.includes("\0")) return false;
  if (decodedPath.split("/").some((segment) => segment === "..")) return false;

  const expectedPrefix = lectureId
    ? `/workspaces/${workspaceId}/${lectureId}/`
    : `/workspaces/${workspaceId}/`;
  return decodedPath.startsWith(expectedPrefix);
}
