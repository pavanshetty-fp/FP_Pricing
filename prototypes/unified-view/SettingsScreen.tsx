import { SlidersHorizontal } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Field, FieldLabel } from "@/components/ui/field";
import { SettingsPage } from "./SettingsPage";
import { setNearestOn, useChangeLog } from "./pricing/changeLogStore";

/*
  Settings — the second account-menu page, alongside Profile.

  PRICING (Yash, 2026-12-03) — the tenant's one pricing setting so far:
  nearest market selection for ship-tos. On, a customer's Market list opens
  on Nearest market. The switch holds at once and lands in the change log.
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
            <Field orientation="horizontal" className="max-w-xl justify-between">
              <FieldLabel htmlFor="nearest-market">Enable nearest market selection for ship-tos</FieldLabel>
              <Switch id="nearest-market" checked={log.nearestOn} onCheckedChange={setNearestOn} />
            </Field>
          ),
        },
      ]}
    />
  );
}
