import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { findRealWorldReference, matchReference } from "../physics/realWorldReferences";
import { ReferenceMatch } from "./ReferenceMatch";

describe("ReferenceMatch", () => {
  it("tabulates published, recorded and simulated notes with their error in cents", () => {
    const reference = findRealWorldReference({ id: "preset-nathan-k5la" })!;
    render(<ReferenceMatch reference={reference} rows={matchReference(reference, [311.13, 370, 415.3, 494, 640])} />);
    const table = screen.getByRole("table", { name: /simulated notes/i });
    expect(within(table).getAllByRole("row")).toHaveLength(6);
    expect(within(table).getByRole("columnheader", { name: "vs recording" })).toBeInTheDocument();
    const last = within(table).getAllByRole("row")[5];
    expect(within(last).getByText("+49 ¢")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/49 cents off: within a quarter-tone/);
    expect(screen.getByRole("link", { name: /Train Horn Acoustics/ })).toHaveAttribute("href", expect.stringContaining("vibrationdata"));
  });

  it("omits columns the reference has no data for and renders nothing without rows", () => {
    const reference = findRealWorldReference({ id: "preset-leslie-a200" })!;
    const { container, rerender } = render(<ReferenceMatch reference={reference} rows={matchReference(reference, [154.7])} />);
    expect(screen.queryByRole("columnheader", { name: "Published (Hz)" })).toBeNull();
    expect(screen.getByRole("columnheader", { name: "Recording (Hz)" })).toBeInTheDocument();
    rerender(<ReferenceMatch reference={reference} rows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
