import { frequencyToNote } from "../physics/engine/analysis";
import type { RealWorldReference, ReferenceToneMatch } from "../physics/realWorldReferences";
import { worstCents } from "../physics/realWorldReferences";

interface Props {
  reference: RealWorldReference;
  rows: ReferenceToneMatch[];
}

function hertz(value: number | null, withNote = false): string {
  if (value === null) return "—";
  const note = withNote ? frequencyToNote(value) : null;
  return `${value.toFixed(value < 1000 ? 1 : 0)}${note ? ` ${note.name}` : ""}`;
}

function cents(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : rounded < 0 ? "−" : "±"}${Math.abs(rounded)} ¢`;
}

function verdict(worst: number): string {
  if (worst < 20) return "in tune with the real horn";
  if (worst < 50) return "within a quarter-tone of the real horn";
  if (worst < 100) return "within a semitone of the real horn";
  return "more than a semitone from the real horn";
}

// How the notes the physical model sounds compare with the published notes
// of the real horn and with the bundled recording of one.
export function ReferenceMatch({ reference, rows }: Props) {
  if (rows.length === 0) return null;
  const hasPublished = rows.some((row) => row.publishedHz !== null);
  const hasRecording = rows.some((row) => row.recordedHz !== null);
  const worst = worstCents(rows);
  return (
    <section className="reference-match" aria-label="Match to the real horn">
      <h3>Match to the real horn</h3>
      <p role="status">
        Worst note is {Math.round(worst)} cents off: {verdict(worst)}.
        {reference.compare === "resonances" && " Tones are the air column's playable resonances."}
      </p>
      <div className="reference-match-scroll">
        <table>
          <caption>Simulated notes against the documented and recorded notes</caption>
          <thead>
            <tr>
              <th scope="col">Tone</th>
              {hasPublished && <th scope="col">Published (Hz)</th>}
              {hasRecording && <th scope="col">Recording (Hz)</th>}
              <th scope="col">Model (Hz, note)</th>
              {hasPublished && <th scope="col">vs published</th>}
              {hasRecording && <th scope="col">vs recording</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                <th scope="row">{index + 1}</th>
                {hasPublished && <td>{hertz(row.publishedHz)}</td>}
                {hasRecording && <td>{hertz(row.recordedHz)}</td>}
                <td>{hertz(row.modelHz, true)}</td>
                {hasPublished && <td>{cents(row.centsVsPublished)}</td>}
                {hasRecording && <td>{cents(row.centsVsRecording)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {reference.published && (
        <p>
          Published: {reference.published.sourceUrl ? <a href={reference.published.sourceUrl} target="_blank" rel="noreferrer">{reference.published.source}</a> : reference.published.source}.
        </p>
      )}
      {reference.recording && (
        <p>
          Recording: <a href={`${import.meta.env.BASE_URL}calibration-samples/${reference.recording.file}`} target="_blank" rel="noreferrer">{reference.recording.file.split("/").pop()}</a>
          {reference.recording.note ? `. ${reference.recording.note}` : "."}
        </p>
      )}
    </section>
  );
}
