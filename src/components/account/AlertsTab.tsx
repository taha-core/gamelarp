import { useQuery } from "@tanstack/react-query";
import { Setting } from "@/components/account/Setting";
import { AlertForm, AlertList } from "@/components/game/PriceAlerts";
import { usePrices } from "@/hooks/use-prices";
import { alertsQueryOptions } from "@/lib/prices";

/** Every price alert in one place, and new ones for the whole wishlist. */
export default function AlertsTab() {
  const alerts = useQuery(alertsQueryOptions);
  const { all, region } = usePrices();
  if (alerts.isPending) return <div className="ghost-box" role="status" aria-label="Loading" />;
  if (alerts.isError) {
    return (
      <div className="form-error" role="alert">
        <p>{alerts.error.message}</p>
        <button type="button" className="btn sm ghost" onClick={() => void alerts.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="settings">
      {all.data?.state === "OFF" && (
        <p className="lead">This server doesn&apos;t read prices yet, so no alert can come true</p>
      )}
      <Setting
        title="Your alerts"
        text="For one game, use Price alert on its page. Set your country under Settings"
      >
        {alerts.data.length > 0 ? <AlertList /> : <p className="setting-value">None yet</p>}
      </Setting>
      <Setting title="Watch your wishlist" text="Every game on it, also those you add later">
        <AlertForm gameSlug={null} region={region} />
      </Setting>
    </div>
  );
}
