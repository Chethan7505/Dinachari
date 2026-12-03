import type { CSSProperties } from "react";

export const CHART_TOOLTIP_CONTENT_STYLE: CSSProperties = {
  backgroundColor: "var(--bg-surface)",
  border: "1px solid var(--border-subtle)",
  borderRadius: "var(--radius-control)",
  color: "var(--text-primary)",
  boxShadow: "0 8px 24px -8px rgba(0, 0, 0, 0.25)",
  fontSize: "12px",
};

export const CHART_TOOLTIP_LABEL_STYLE: CSSProperties = {
  color: "var(--text-primary)",
  fontWeight: 600,
  marginBottom: "2px",
};

export const CHART_TOOLTIP_ITEM_STYLE: CSSProperties = {
  color: "var(--text-secondary)",
};
