import { BellRing } from "lucide-react";
import { PageHeader } from "../components/common/PageHeader";
import { EmptyState } from "../components/common/States";

export function AlertsPage() {
  return (
    <div>
      <PageHeader title="Alerts" subtitle="Field-specific, calendar-aware anomaly detection." />
      <EmptyState
        icon={<BellRing size={30} className="state-icon" />}
        title="The anomaly detection engine isn't wired up yet"
        message="This page will list open field alerts (underperformance, no-green-up, possible flood, possible conversion, kebele drought watch) once the detection engine runs. Field-level NDVI/NDMI/S1 data is already flowing in — see a field's detail page for the raw time series."
      />
    </div>
  );
}
