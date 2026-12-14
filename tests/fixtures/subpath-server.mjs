// Serve the production build under the same /WayHome/ prefix as GitHub Pages.
import { createSessionService } from "../../server/session-service.mjs";
const app = createSessionService();
const handle = app.server.listeners("request")[0];
app.server.removeAllListeners("request");
app.server.on("request", (req, res) => {
  if (req.url.startsWith("/WayHome/"))
    req.url = req.url.slice("/WayHome".length);
  return handle(req, res);
});
app.server.listen(8789, "127.0.0.1");
process.on("SIGTERM", () => app.close());
