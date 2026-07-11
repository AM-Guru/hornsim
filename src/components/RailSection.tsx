import type { ReactNode } from "react";

interface Props {
  title: string;
  defaultOpen?: boolean;
  children: ReactNode;
}

// A collapsible rail section: the eyebrow-styled summary is the section's
// only title (the wrapped panel's own heading is hidden by CSS), so the rails
// read as a clean, scannable accordion.
export function RailSection({ title, defaultOpen = true, children }: Props) {
  return (
    <details className="rail-section" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="rail-section-body">{children}</div>
    </details>
  );
}
