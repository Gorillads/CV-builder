import type { AppState } from "./model/types";
import { getActiveDocStore } from "./state/tabs";

/** A small, explicit control surface for driving the app from outside the
 *  browser (an MCP server, a Playwright script) instead of simulating UI
 *  clicks — the existing JSON import flow (ImportExportBar) opens a new
 *  tab and shows a confirm dialog, which is awkward for a tight automation
 *  loop that wants to edit the *current* tab's content and keep reading it
 *  back. Dev-only: never bundled into a production build (import.meta.env.DEV
 *  is statically replaced and dead-code-eliminated by Vite), so it adds no
 *  surface for a real visitor's console. */
declare global {
  interface Window {
    __cvBuilderAutomation?: {
      getState(): string;
      setState(data: Partial<AppState>): void;
    };
  }
}

export function installDevAutomationHook(): void {
  if (!import.meta.env.DEV) return;
  window.__cvBuilderAutomation = {
    getState: () => getActiveDocStore().getState().exportJsonText(),
    setState: (data) => getActiveDocStore().getState().commitJsonImport(data),
  };
}
