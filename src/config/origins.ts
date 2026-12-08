const configuredOrigins = (process.env.CLIENT_URL || "")
  .split(",")
  .map((entry) => {
    try {
      return new URL(entry.trim()).origin;
    } catch {
      return "";
    }
  })
  .filter(Boolean);

const allowedOrigins = new Set([
  "http://localhost:3000",
  "http://localhost:3001",
  "https://kktv-lake.vercel.app",
  ...configuredOrigins,
]);

export function isAllowedOrigin(origin?: string): boolean {
  if (!origin || allowedOrigins.has(origin)) return true;

  return /^https:\/\/[a-z0-9-]+--\d+--preview\.chatgpt\.site$/i.test(origin);
}

export function originCallback(
  origin: string | undefined,
  callback: (error: Error | null, allowed?: boolean) => void
) {
  if (isAllowedOrigin(origin)) return callback(null, true);
  callback(new Error("Origin is not allowed by CORS"));
}
