import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@/index.css";
import { PreferencesProvider } from "@/components/preferences";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QuotesMockScreen } from "./quotes-mock/QuotesMockScreen";

/* THE QUOTES MOCK (Yash, 2026-12-17) — the live Sales app's quote, priced
   from Pricing, on its own page (quotes-mock/). No app
   shell: open it and it is the quotes. */
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PreferencesProvider>
      <TooltipProvider>
        <div className="h-screen">
          <QuotesMockScreen />
        </div>
      </TooltipProvider>
      <Toaster position="bottom-right" />
    </PreferencesProvider>
  </StrictMode>,
);
