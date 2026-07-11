import { render, screen } from "@testing-library/react";
import App from "./App";

describe("HornSim app shell", () => {
  it("renders the simulator as the first screen", () => {
    render(<App />);

    expect(screen.getByRole("heading", { name: "HornSim" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run simulation" })).toBeInTheDocument();
  });
});
