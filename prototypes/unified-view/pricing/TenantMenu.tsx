import { Building2 } from "lucide-react";
import {
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { TENANTS, setTenant, tenantName, useTenant, type TenantId } from "./tenant";

/* TENANT (Yash, 2026-12-07) — which tenant the mock plays, from the account
   menu: All, Agriland or Rolfson, each with its own customers, taxes, fees and
   Pricing settings. */
export function TenantMenu() {
  const tenant = useTenant();
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Building2 /> <span className="flex-1">Tenant</span>
        <span className="text-xs text-muted-foreground">{tenantName(tenant)}</span>
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuRadioGroup value={tenant} onValueChange={(v) => setTenant(v as TenantId)}>
          {TENANTS.map((t) => (
            <DropdownMenuRadioItem key={t.id} value={t.id}>
              {t.name}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
