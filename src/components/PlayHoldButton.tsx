import { useRef, useState } from "react";

interface Props {
  onPlayStart: () => void;
  onPlayStop: () => void;
}

// How long a press can last and still read as a tap (toggle) instead of a hold.
const TAP_MS = 300;

// Two ways to play: a quick tap latches the voice on until the next tap, and a
// press-and-hold sustains only while held (attack while held, decay on
// release). Pointer capture guarantees the release even if the cursor drifts.
export function PlayHoldButton({ onPlayStart, onPlayStop }: Props) {
  const holding = useRef(false);
  const latched = useRef(false);
  const stopOnRelease = useRef(false);
  const pressStartedAtMs = useRef(0);
  const [playing, setPlaying] = useState(false);

  function press() {
    if (holding.current) return;
    holding.current = true;
    pressStartedAtMs.current = performance.now();
    if (latched.current) {
      // Already latched on: this press is the "off" tap.
      stopOnRelease.current = true;
      return;
    }
    stopOnRelease.current = false;
    setPlaying(true);
    onPlayStart();
  }

  function release() {
    if (!holding.current) return;
    holding.current = false;
    const heldMs = performance.now() - pressStartedAtMs.current;
    if (stopOnRelease.current) {
      stop();
      return;
    }
    if (heldMs < TAP_MS) {
      latched.current = true; // quick tap: keep playing until tapped again
      return;
    }
    stop(); // long press: hold-to-play, released
  }

  function stop() {
    latched.current = false;
    stopOnRelease.current = false;
    setPlaying(false);
    onPlayStop();
  }

  function handleBlur() {
    // A hold in progress must not stick if focus leaves; a latched tap keeps
    // sounding — that is the point of the toggle.
    if (holding.current && !latched.current) {
      holding.current = false;
      stop();
    }
  }

  return (
    <button
      type="button"
      className={`play-preview-button${playing ? " is-playing" : ""}`}
      aria-label="Play preview (tap toggles, hold sustains)"
      title="Tap to toggle · hold to sustain"
      aria-pressed={playing}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture?.(event.pointerId);
        press();
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(event) => {
        if ((event.key === " " || event.key === "Enter") && !event.repeat) {
          event.preventDefault();
          press();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          release();
        }
      }}
      onBlur={handleBlur}
    >
      {playing ? "◼ Playing…" : "▶ Play"}
    </button>
  );
}
