import { fireEvent, render, screen } from "@testing-library/react";
import { vi } from "vitest";
import { PlayHoldButton } from "./PlayHoldButton";

function pressFor(button: HTMLElement, milliseconds: number, nowSpy: ReturnType<typeof vi.spyOn>) {
  const base = 10_000 + Math.random() * 1000;
  nowSpy.mockReturnValue(base);
  fireEvent.pointerDown(button);
  nowSpy.mockReturnValue(base + milliseconds);
  fireEvent.pointerUp(button);
}

describe("PlayHoldButton", () => {
  it("latches on with a quick tap and off with a second tap", () => {
    const onPlayStart = vi.fn();
    const onPlayStop = vi.fn();
    const nowSpy = vi.spyOn(performance, "now");
    render(<PlayHoldButton onPlayStart={onPlayStart} onPlayStop={onPlayStop} />);
    const button = screen.getByRole("button");

    pressFor(button, 50, nowSpy); // quick tap: starts and stays playing
    expect(onPlayStart).toHaveBeenCalledTimes(1);
    expect(onPlayStop).not.toHaveBeenCalled();
    expect(button).toHaveAttribute("aria-pressed", "true");

    pressFor(button, 50, nowSpy); // second tap: stops
    expect(onPlayStop).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-pressed", "false");
    nowSpy.mockRestore();
  });

  it("sustains while held and stops on release", () => {
    const onPlayStart = vi.fn();
    const onPlayStop = vi.fn();
    const nowSpy = vi.spyOn(performance, "now");
    render(<PlayHoldButton onPlayStart={onPlayStart} onPlayStop={onPlayStop} />);
    const button = screen.getByRole("button");

    pressFor(button, 900, nowSpy); // long hold: stops when released
    expect(onPlayStart).toHaveBeenCalledTimes(1);
    expect(onPlayStop).toHaveBeenCalledTimes(1);
    expect(button).toHaveAttribute("aria-pressed", "false");
    nowSpy.mockRestore();
  });

  it("holds and releases from the keyboard", () => {
    const onPlayStart = vi.fn();
    const onPlayStop = vi.fn();
    const nowSpy = vi.spyOn(performance, "now");
    render(<PlayHoldButton onPlayStart={onPlayStart} onPlayStop={onPlayStop} />);
    const button = screen.getByRole("button");

    nowSpy.mockReturnValue(5000);
    fireEvent.keyDown(button, { key: " " });
    expect(onPlayStart).toHaveBeenCalledTimes(1);
    nowSpy.mockReturnValue(5900);
    fireEvent.keyUp(button, { key: " " });
    expect(onPlayStop).toHaveBeenCalledTimes(1);
    nowSpy.mockRestore();
  });
});
