import { PanelsTopLeft, SlidersHorizontal } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Field, FieldLabel } from "@/components/ui/field";
import { DetailViewChoice } from "./RecordSheet";
import { SettingsPage } from "./SettingsPage";
import { setLocationTaxOn, setNearestOn, useChangeLog } from "./pricing/changeLogStore";

/*
  Settings — the second account-menu page, alongside Profile.

  PRICING (Yash, 2026-12-03) — the tenant's one pricing setting so far:
  nearest market selection for ship-tos. On, a customer's Market list opens
  on Nearest market. The switch holds at once and lands in the change log.

  LOCATION-BASED TAXES (Yash, 2026-12-05) — the second: on, every tax carries
  an applicable jurisdiction (Pricing setup › Tax), as on the dev tenant.

  INFORMATION PAGE VIEW (Yash, 2026-12-24) — how records open, in every
  module; moved here from each list's gear.
*/
export function SettingsScreen() {
  const log = useChangeLog();
  return (
    <SettingsPage
      sections={[
        {
          key: "pricing",
          label: "Pricing",
          icon: <SlidersHorizontal />,
          content: (
            <div className="flex max-w-xl flex-col gap-6">
              <Field orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor="nearest-market">Enable nearest market selection for ship-tos</FieldLabel>
                <Switch id="nearest-market" checked={log.nearestOn} onCheckedChange={setNearestOn} />
              </Field>
              <Field orientation="horizontal" className="justify-between">
                <FieldLabel htmlFor="location-taxes">Enable location-based taxes</FieldLabel>
                <Switch id="location-taxes" checked={log.locationTaxOn} onCheckedChange={setLocationTaxOn} />
              </Field>
            </div>
          ),
        },
        {
          key: "page-view",
          label: "Information page view",
          icon: <PanelsTopLeft />,
          content: (
            <div className="max-w-sm">
              <DetailViewChoice />
            </div>
          ),
        },
      ]}
    />
  );
}
