interface Props {
  onAddOutletBranch: () => void;
}

export function AssemblyTools({ onAddOutletBranch }: Props) {
  return (
    <section className="assembly-tools" aria-label="Assembly tools">
      <h3>Assembly</h3>
      <button type="button" onClick={onAddOutletBranch}>Add outlet branch</button>
    </section>
  );
}
