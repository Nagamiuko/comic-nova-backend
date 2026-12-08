/** Accept only HTTPS Google Drive file links, never arbitrary remote URLs. */
export function getGoogleDriveFileId(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2048) return null;

  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname)) return null;
    const pathMatch = url.pathname.match(/\/(?:file|document|spreadsheets|presentation|forms)\/d\/([^/]+)/);
    const id = pathMatch?.[1] || url.searchParams.get("id") || "";
    return /^[A-Za-z0-9_-]{10,200}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export type DriveMediaType = "image" | "video" | "file";

export interface DriveMediaLink {
  url: string;
  mediaType: DriveMediaType;
  label: string | null;
}

export function toStoredDriveMediaUrl(link: DriveMediaLink): string {
  const id = getGoogleDriveFileId(link.url);
  if (!id) throw new Error("Invalid Google Drive file link");

  const url = link.mediaType === "image"
    ? new URL(`https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`)
    : new URL(`https://drive.google.com/file/d/${encodeURIComponent(id)}/${link.mediaType === "video" ? "preview" : "view"}`);
  if (link.label) url.hash = new URLSearchParams({ cnLabel: link.label }).toString();
  return url.toString();
}

export function mediaTypeFromDriveUrl(value: string): DriveMediaType {
  try {
    const url = new URL(value);
    if (url.hostname !== "drive.google.com") return "image";
    if (url.pathname.endsWith("/preview")) return "video";
    if (url.pathname === "/uc" && url.searchParams.get("export") === "view") return "image";
    if (url.pathname.endsWith("/view")) return "file";
  } catch {
    // Existing uploaded media is an image URL rather than a Drive share URL.
  }
  return "image";
}

export function labelFromMediaUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return new URLSearchParams(url.hash.replace(/^#/, "")).get("cnLabel");
  } catch {
    return null;
  }
}

export function withMediaMetadata<T extends { imageUrl: string }>(media: T): T & { mediaType: DriveMediaType; label: string | null } {
  return {
    ...media,
    mediaType: mediaTypeFromDriveUrl(media.imageUrl),
    label: labelFromMediaUrl(media.imageUrl),
  };
}

export function parseDriveMediaLinks(value: unknown): DriveMediaLink[] | null {
  let links: unknown = value;
  if (typeof value === "string") {
    try {
      links = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(links)) return null;

  const parsed: DriveMediaLink[] = [];
  for (const item of links) {
    if (!item || typeof item !== "object") return null;
    const raw = item as Record<string, unknown>;
    const url = typeof raw.url === "string" ? raw.url.trim() : "";
    const mediaType = raw.mediaType;
    if (!url || !getGoogleDriveFileId(url)) return null;
    if (mediaType !== "image" && mediaType !== "video" && mediaType !== "file") return null;
    const label = typeof raw.label === "string" ? raw.label.trim().slice(0, 150) || null : null;
    parsed.push({ url, mediaType, label });
  }
  return parsed;
}
