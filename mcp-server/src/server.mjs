#!/usr/bin/env node
/** MCP server that drives a running CV-builder dev instance with Playwright,
 *  so an agent tailoring a CV to a job posting can see the real rendered
 *  result instead of editing a JSON file blind.
 *
 *  Requires the app's dev server running separately (`npm run dev`) — this
 *  does not start it, so the same instance stays open across tool calls and
 *  across agent turns, matching how you'd use the app by hand. Point
 *  CV_BUILDER_URL at it if it's not on the default port.
 *
 *  Tools are deliberately thin wrappers over:
 *   - window.__cvBuilderAutomation (src/devAutomation.ts, dev-only) for
 *     reading/writing the full AppState JSON — the same shape the app's own
 *     "Export JSON" / "Import JSON" buttons use, just without the import
 *     flow's new-tab-and-confirm-dialog behavior, which is awkward for a
 *     tight edit→look→edit loop.
 *   - a Playwright screenshot of the one visible .cv-page (the app also
 *     keeps hidden measurement/appendix copies with the same classes, so
 *     this is pinned down explicitly rather than screenshotting "the first
 *     match").
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { chromium } from "playwright";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.CV_BUILDER_URL || "http://localhost:5188/CV-builder/";
const PRESETS = ["Klassisk", "Moderne", "Kunstnerisk"];

let browser = null;
let page = null;

async function getPage() {
  if (page) return page;
  // Only needed when the environment's Chromium binary doesn't match the
  // version Playwright shipped with (e.g. a sandbox with a pinned browser
  // install) — leave unset for a normal `npx playwright install chromium`.
  const launchOptions = process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
    : {};
  browser = await chromium.launch(launchOptions);
  page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE_URL);
  return page;
}

async function requireAutomationHook(p) {
  const hasHook = await p.evaluate(() => typeof window.__cvBuilderAutomation !== "undefined");
  if (!hasHook) {
    throw new Error(
      "window.__cvBuilderAutomation is missing — this tool only works against the Vite " +
        "dev server (`npm run dev`), not a production build, and the page may not have " +
        "finished loading yet.",
    );
  }
}

function visiblePageLocator(p) {
  // .cv-measure-hidden (offscreen overflow measurement) and .cv-appendix
  // (the "Bilag" page) share .cv-page's classes but aren't the one page a
  // person actually looks at.
  return p.locator(".cv-page").filter({
    hasNot: p.locator(":scope.cv-measure-hidden, :scope.cv-appendix"),
  });
}

const server = new McpServer({ name: "cv-builder", version: "0.1.0" });

server.registerTool(
  "load_preset",
  {
    title: "Load a built-in CV preset",
    description:
      "Clears any existing content in the running CV-builder tab and loads one of the three " +
      "built-in presets as a starting point (Klassisk, Moderne, or Kunstnerisk). Call this " +
      "once at the start of a session before reading or editing content.",
    inputSchema: {
      preset: z.enum(PRESETS).describe("Which built-in preset to load"),
    },
  },
  async ({ preset }) => {
    const p = await getPage();
    await p.evaluate(() => {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("cv-builder"))
        .forEach((k) => localStorage.removeItem(k));
    });
    await p.reload();
    await p.waitForTimeout(400);
    await p.getByRole("button", { name: "Indhold", exact: true }).click();
    await p.waitForTimeout(100);
    await p.getByRole("button", { name: preset, exact: true }).click();
    await p.waitForTimeout(400);
    return { content: [{ type: "text", text: `Loaded preset "${preset}".` }] };
  },
);

server.registerTool(
  "new_tab",
  {
    title: "Open a new, blank tab",
    description:
      "Opens a new blank tab and makes it active — every other tool (get_cv_json, " +
      "set_cv_json, screenshot_preview, export_pdf) always operates on whichever tab is " +
      "currently active, so call this before drafting a document that isn't the CV itself " +
      "(e.g. a cover letter) in order to keep it separate rather than overwriting the open " +
      "CV. The app supports exactly this — several documents open side by side, one tab " +
      "each (see TabBar.tsx).",
    inputSchema: {},
  },
  async () => {
    const p = await getPage();
    const tabCountBefore = await p.locator(".tab-item").count();
    await p.getByTitle(/Åbn ny fane|Open new tab/).click();
    await p.locator(".tab-item").nth(tabCountBefore).waitFor({ state: "visible" });
    await p.waitForTimeout(150);
    return { content: [{ type: "text", text: "Opened a new tab and made it active." }] };
  },
);

server.registerTool(
  "get_cv_json",
  {
    title: "Read the current CV as JSON",
    description:
      "Returns the full current document state as JSON (header, categories, items, " +
      "activities, which are selected/on, display variants, and design tokens) — the same " +
      "shape the app's own 'Export JSON' produces. Read this before editing so you work from " +
      "real content instead of guessing the current state.",
    inputSchema: {},
  },
  async () => {
    const p = await getPage();
    await requireAutomationHook(p);
    const json = await p.evaluate(() => window.__cvBuilderAutomation.getState());
    return { content: [{ type: "text", text: json }] };
  },
);

server.registerTool(
  "set_cv_json",
  {
    title: "Write CV content and settings",
    description:
      "Replaces the current document's content and settings with the given JSON (same shape " +
      "as get_cv_json's output — a partial object is fine, missing fields fall back to " +
      "defaults). Use this to select/deselect categories and items, reorder them, rewrite " +
      "text, or change display variants and design tokens. After calling this, use " +
      "screenshot_preview to see the actual rendered result before deciding whether to " +
      "adjust further.",
    inputSchema: {
      state: z.record(z.string(), z.unknown()).describe("Partial AppState JSON to apply"),
    },
  },
  async ({ state }) => {
    const p = await getPage();
    await requireAutomationHook(p);
    await p.evaluate((data) => window.__cvBuilderAutomation.setState(data), state);
    await p.waitForTimeout(150);
    return { content: [{ type: "text", text: "CV state updated." }] };
  },
);

server.registerTool(
  "screenshot_preview",
  {
    title: "Screenshot the rendered CV",
    description:
      "Takes a screenshot of the actual rendered CV preview as it looks right now — use this " +
      "after set_cv_json to check real layout: whether content overflows to a second page, " +
      "whether a column or section looks empty or cramped, whether the chosen density/variant " +
      "reads well. Look at the image yourself rather than assuming the JSON edit worked as " +
      "intended.",
    inputSchema: {},
  },
  async () => {
    const p = await getPage();
    const target = visiblePageLocator(p);
    await target.first().waitFor({ state: "visible" });
    const png = await target.first().screenshot();
    return {
      content: [{ type: "image", data: png.toString("base64"), mimeType: "image/png" }],
    };
  },
);

server.registerTool(
  "export_pdf",
  {
    title: "Export the CV as a real PDF",
    description:
      "Generates a real PDF of the CV exactly as the app's own 'Print / Save as PDF' button " +
      "would, and writes it to the given path. Triggers the actual print button rather than " +
      "rendering a PDF independently, so it waits the same way the app itself does for " +
      "pagination to settle (fonts swapping in, category heights re-measuring) before " +
      "capturing the page — see the app's handlePrint for why that matters: capturing too " +
      "early can bake in an extra, unnecessary appendix page. Call get_cv_json first if you " +
      "want to hand back the JSON alongside the PDF.",
    inputSchema: {
      output_path: z.string().describe("Absolute filesystem path to write the PDF to"),
    },
  },
  async ({ output_path }) => {
    const p = await getPage();
    await requireAutomationHook(p);

    // Stand in for the browser's native print dialog, which Playwright
    // can't drive headlessly — the real handlePrint still runs in full
    // (fonts.ready, then its pagination-quiet poll) and calls this the
    // moment it would otherwise have opened that dialog, so page.pdf()
    // below captures the exact same settled DOM a real print would.
    const printReadyPromise = p.evaluate(
      () =>
        new Promise((resolve) => {
          window.print = () => resolve(true);
        }),
    );
    await p.getByRole("button", { name: /Print|Udskriv/i }).click();
    await printReadyPromise;

    const pdfBuffer = await p.pdf({ printBackground: true, preferCSSPageSize: true });
    await mkdir(path.dirname(output_path), { recursive: true });
    await writeFile(output_path, pdfBuffer);

    const pageCount = await p.evaluate(() => {
      return Array.from(document.querySelectorAll(".cv-page")).filter(
        (el) => !el.classList.contains("cv-measure-hidden"),
      ).length;
    });

    return {
      content: [
        {
          type: "text",
          text: `PDF written to ${output_path} (${pageCount} page${pageCount === 1 ? "" : "s"}).`,
        },
      ],
    };
  },
);

server.registerTool(
  "close_session",
  {
    title: "Close the browser session",
    description: "Closes the Playwright browser. Call this when you're done with the task.",
    inputSchema: {},
  },
  async () => {
    if (browser) {
      await browser.close();
      browser = null;
      page = null;
    }
    return { content: [{ type: "text", text: "Session closed." }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
