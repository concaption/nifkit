"use client";
import { Cloud, CreditCard, Globe, Monitor } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import type { DeviceClass } from "@/lib/device-meta";
import type { Runtime } from "@/lib/tool-meta";
import { ATTR_VARIANT, type AttrKind } from "./attr-badge";
import { useUi } from "./UiProvider";

function AttrBadge({ kind, icon: Icon, children }: { kind: AttrKind; icon: typeof Globe; children: React.ReactNode }) {
  return (
    <Badge variant={ATTR_VARIANT[kind]} size="xs" bordered icon={<Icon size={12} aria-hidden="true" />}>
      {children}
    </Badge>
  );
}

/** Small "Uses the web" / "Cloud" / "Paid" / "Desktop only" badges for cards. Free + local + any device is the default and shows nothing. */
export default function ToolAttrBadges({ runtime, paid, device }: { runtime: Runtime; paid: boolean; device?: DeviceClass | null }) {
  const ui = useUi();
  if (runtime === "local" && !paid && !device) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      {runtime === "web" && (
        <AttrBadge kind="web" icon={Globe}>
          {ui.web}
        </AttrBadge>
      )}
      {runtime === "cloud" && (
        <AttrBadge kind="cloud" icon={Cloud}>
          {ui.cloud}
        </AttrBadge>
      )}
      {device && (
        <AttrBadge kind={device === "only" ? "deviceOnly" : "deviceBest"} icon={Monitor}>
          {device === "only" ? ui.deviceOnly : ui.deviceBest}
        </AttrBadge>
      )}
      {paid && (
        <AttrBadge kind="paid" icon={CreditCard}>
          {ui.paid}
        </AttrBadge>
      )}
    </span>
  );
}
