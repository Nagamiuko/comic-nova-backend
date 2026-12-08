"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGoogleDriveFileId = getGoogleDriveFileId;
exports.toStoredDriveMediaUrl = toStoredDriveMediaUrl;
exports.mediaTypeFromDriveUrl = mediaTypeFromDriveUrl;
exports.labelFromMediaUrl = labelFromMediaUrl;
exports.withMediaMetadata = withMediaMetadata;
exports.parseDriveMediaLinks = parseDriveMediaLinks;
/** Accept only HTTPS Google Drive file links, never arbitrary remote URLs. */
function getGoogleDriveFileId(value) {
    if (typeof value !== "string" || value.length > 2048)
        return null;
    try {
        const url = new URL(value.trim());
        if (url.protocol !== "https:" || !["drive.google.com", "docs.google.com"].includes(url.hostname))
            return null;
        const pathMatch = url.pathname.match(/\/(?:file|document|spreadsheets|presentation|forms)\/d\/([^/]+)/);
        const id = pathMatch?.[1] || url.searchParams.get("id") || "";
        return /^[A-Za-z0-9_-]{10,200}$/.test(id) ? id : null;
    }
    catch {
        return null;
    }
}
function toStoredDriveMediaUrl(link) {
    const id = getGoogleDriveFileId(link.url);
    if (!id)
        throw new Error("Invalid Google Drive file link");
    const url = link.mediaType === "image"
        ? new URL(`https://drive.google.com/uc?export=view&id=${encodeURIComponent(id)}`)
        : new URL(`https://drive.google.com/file/d/${encodeURIComponent(id)}/${link.mediaType === "video" ? "preview" : "view"}`);
    if (link.label)
        url.hash = new URLSearchParams({ cnLabel: link.label }).toString();
    return url.toString();
}
function mediaTypeFromDriveUrl(value) {
    try {
        const url = new URL(value);
        if (url.hostname !== "drive.google.com")
            return "image";
        if (url.pathname.endsWith("/preview"))
            return "video";
        if (url.pathname === "/uc" && url.searchParams.get("export") === "view")
            return "image";
        if (url.pathname.endsWith("/view"))
            return "file";
    }
    catch {
        // Existing uploaded media is an image URL rather than a Drive share URL.
    }
    return "image";
}
function labelFromMediaUrl(value) {
    try {
        const url = new URL(value);
        return new URLSearchParams(url.hash.replace(/^#/, "")).get("cnLabel");
    }
    catch {
        return null;
    }
}
function withMediaMetadata(media) {
    return {
        ...media,
        mediaType: mediaTypeFromDriveUrl(media.imageUrl),
        label: labelFromMediaUrl(media.imageUrl),
    };
}
function parseDriveMediaLinks(value) {
    let links = value;
    if (typeof value === "string") {
        try {
            links = JSON.parse(value);
        }
        catch {
            return null;
        }
    }
    if (!Array.isArray(links))
        return null;
    const parsed = [];
    for (const item of links) {
        if (!item || typeof item !== "object")
            return null;
        const raw = item;
        const url = typeof raw.url === "string" ? raw.url.trim() : "";
        const mediaType = raw.mediaType;
        if (!url || !getGoogleDriveFileId(url))
            return null;
        if (mediaType !== "image" && mediaType !== "video" && mediaType !== "file")
            return null;
        const label = typeof raw.label === "string" ? raw.label.trim().slice(0, 150) || null : null;
        parsed.push({ url, mediaType, label });
    }
    return parsed;
}
