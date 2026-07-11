import type { ReactNode } from "react";

interface Props {
  toolbar: ReactNode;
  objectTree: ReactNode;
  canvas: ReactNode;
  inspector: ReactNode;
  footer: ReactNode;
}

export function AppShell({ toolbar, objectTree, canvas, inspector, footer }: Props) {
  return (
    <main className="workstation">
      <header className="app-header">
        <div className="app-brand">
          <h1>HornSim</h1>
          <p>Acoustic design and resonance simulation</p>
        </div>
        <div className="app-toolbar">{toolbar}</div>
      </header>
      {objectTree}
      {canvas}
      <aside className="inspector-stack">{inspector}</aside>
      {footer}
    </main>
  );
}
