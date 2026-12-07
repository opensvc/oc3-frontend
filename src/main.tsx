import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "@tanstack/react-router";
import "@fontsource-variable/ibm-plex-sans";
import "@/styles/index.css";
import "@/i18n";
import { queryClient } from "@/lib/query";
import { router } from "@/app/router";
import { applyPalette, applyTheme, cachedPalette, cachedTheme } from "@/lib/theme";
import { applyLanguage, cachedLanguage } from "@/lib/language";

// Before the first render: the cached choices, otherwise the system theme, the
// standard palette and the browser's language.
applyTheme(cachedTheme());
applyPalette(cachedPalette());
applyLanguage(cachedLanguage());

// The worker answering with the offline page when the network is down; not in
// the single-file build, which has no other file to serve it from.
if ("serviceWorker" in navigator && import.meta.env.MODE !== "single") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // Without the worker, the browser shows its own page when offline.
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
