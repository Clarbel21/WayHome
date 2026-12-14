import { chromium } from "@playwright/test";
import { writeFile } from "node:fs/promises";
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#234d3e"/><path d="M257 196C186 211 154 158 156 118c63-7 115 10 115 74" fill="#c6db9f"/><path d="M270 190c-2-54 40-82 91-76 0 50-36 91-91 76" fill="#8eae72"/><path d="M267 182v64" stroke="#b7cd91" stroke-width="14" stroke-linecap="round"/><rect x="136" y="222" width="240" height="169" rx="80" fill="#e5edcb"/><ellipse cx="216" cy="293" rx="10" ry="14" fill="#234d3e"/><ellipse cx="296" cy="293" rx="10" ry="14" fill="#234d3e"/><path d="M237 327q19 20 38 0" fill="none" stroke="#234d3e" stroke-width="8" stroke-linecap="round"/></svg>`;
await writeFile("public/icons/app.svg", svg);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
for (const size of [192, 512]) {
  const page = await browser.newPage({
    viewport: { width: size, height: size },
    deviceScaleFactor: 1,
  });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:100vw;height:100vh}</style>${svg}`,
  );
  await page.screenshot({ path: `public/icons/app-${size}.png` });
  await page.close();
  if (size === 512)
    await writeFile(
      "public/icons/app-maskable-512.png",
      await (
        await import("node:fs/promises")
      ).readFile("public/icons/app-512.png"),
    );
}
await browser.close();
