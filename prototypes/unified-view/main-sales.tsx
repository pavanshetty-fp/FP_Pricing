import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import { PreferencesProvider } from "@/components/preferences";
import { Toaster } from "@/components/ui/sonner";
import { UnifiedView } from "./UnifiedView";

/* THE SALES BUILD (Yash, 2026-12-18) — the same app, opening on Sales;
   the other modules stay reachable. The Pricing build (main.tsx) still
   opens on Pricing. */
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PreferencesProvider>
      <UnifiedView landing="sales" />
      <Toaster position="bottom-right" />
    </PreferencesProvider>
  </StrictMode>
);
