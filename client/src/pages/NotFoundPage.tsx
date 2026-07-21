import { Link } from "react-router-dom";
import { Sprout } from "lucide-react";

export function NotFoundPage() {
  return (
    <div className="state-block" style={{ paddingTop: "var(--space-12)" }}>
      <Sprout size={32} className="state-icon" />
      <span className="state-title">Page not found</span>
      <span>The page you're looking for doesn't exist.</span>
      <Link to="/" className="btn btn-primary">Back to Dashboard</Link>
    </div>
  );
}
