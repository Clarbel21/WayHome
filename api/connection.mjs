import { createCloudHandler } from "../server/cloud-session.mjs";
const handler = createCloudHandler({
  url: process.env.SUPABASE_URL,
  secretKey: process.env.SUPABASE_SECRET_KEY,
  publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY,
  allowedOrigins: (process.env.ALLOWED_ORIGINS ?? "https://clarbel21.github.io")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean),
});
export default function connection(req, res) {
  const url = new URL(req.url, "https://localhost");
  const route = url.searchParams.get("route");
  if (route) req.url = `/api/${route}`;
  return handler(req, res);
}
