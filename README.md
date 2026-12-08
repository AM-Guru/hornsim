# HornSim

HornSim is a browser-based acoustic horn simulator and editor. It combines an editable horn network, material and atmosphere models, time-domain and transfer-matrix solvers, synthesized playback, measurement views, and sourced calibration recordings in a React and TypeScript application.

## Development

HornSim requires a current Node.js release and npm.

```bash
npm install
npm run dev
```

Run the automated checks with:

```bash
npm test
npm run build
npm run e2e
```

`npm run verify` runs all three checks in sequence.

## Physical sound engine

By default HornSim determines what a design sounds like from its physics rather than from a table of documented tones. The pipeline is:

1. **Air column** (`src/physics/engine/boreNetwork.ts`): the bore network is solved in the frequency domain as a lossy transfer-matrix tree. It includes visco-thermal wall losses, yielding walls (material stiffness, density, damping and wall thickness), tone holes, cavities, valve constrictions and engaged bypass loops, branches, capped (closed) ends and open ends with a radiation impedance valid at every frequency.
2. **Impulse responses** (`impulse.ts`): the input reflectance and the throat-to-listener transfer are turned into a reflection filter and a radiation filter.
3. **Sound generator** (`runtime.ts`): a nonlinear generator is coupled to the air column sample by sample. The pitch, loudness, spectrum, attack and overblowing behaviour emerge from that feedback loop.
4. **Listener** (`runtime.ts`, `compile.ts`): wall shell modes, turbulence, vortex shedding from parts in the airstream, wave steepening at high level, Doppler, air absorption, ground reflection and reverberation.

| Generator | Models | Pitch is set by |
| --- | --- | --- |
| Diaphragm valve | Train, truck and ship air horns | The bell's air column entraining the diaphragm |
| Lips | Trumpet, trombone, bugle, vuvuzela | Lip tension choosing one bore resonance |
| Beating reed | Clarinet-style reed pipes | The bore's impedance peaks |
| Air jet on an edge | Flutes, recorders, organ flue pipes, steam whistles | Pipe modes selected by jet transit time (overblows with pressure) |
| Rotor chopper | Mechanical air-raid and tornado sirens | Ports x rev/s, with spin-up and coast-down |
| Compression driver | Electronic sirens and alert tones (wail, yelp, hi-lo, two-tone) | The tone program, coloured by the horn |
| Toothed wheel + diaphragm | Klaxons | Teeth x rev/s |
| Turbulent jet | Nozzles and blasts | Broadband noise coloured by the bore |

In the app, the **Sound generators** panel edits generators, shows what each voice actually sounds (frequency, note and cents, SPL at 1 m, air use, air-column resonances, wall modes, impedance curve), cuts a bell or pipe to a requested note, and edits tone holes. Play uses an AudioWorklet running the same model live, so valves, tone holes, pressure and geometry edits bend a held note. Export WAV renders the model offline and follows timeline automation. The earlier modal voice remains available under **Sound engine**.

Train-horn, steam-whistle and lip-blown presets are cut to their documented notes when loaded (`src/presets/voicing.ts`): each bell or pipe is trimmed until its resonance matches, then blown in simulation and trimmed again until the note it actually sounds is right (`tuneGeneratorToSoundingFrequency`).

### Checked against real horns

`src/physics/realWorldReferences.ts` lists, per preset, the notes the maker or the literature publishes and the notes measured in the bundled recording. `scripts/analyze-recordings.py` (ffmpeg + numpy) reproduces the measurements. `realWorldReferences.test.ts` renders every listed preset with the physical engine and fails if any note strays more than 60 cents from the published value (110 cents where a single recording is the only source).

| Horn | Published (Hz) | Recording (Hz) | Physical model (Hz) |
| --- | --- | --- | --- |
| Nathan K5LA | 311 / 370 / 415 / 494 / 622 | 321 / 388 / 434 / 518 / 642 | 311 / 370 / 416 / 495 / 623 |
| Nathan P5 (original tuning) | 277 / 330 / 392 / 440 / 554 | 270 / 315 / 371 / 430 / 522 | 277 / 329 / 393 / 441 / 556 |
| Leslie S3L / RS-3L | 255 / 311 / 440 | 263 / 321 / 455 | 255 / 311 / 442 |
| Leslie A-200 | - | 154 | 155 |
| Wabco E2 | - | 151 | 151 |
| Federal Thunderbolt 1003 | 6:5 dual tone | 540 / 648 | 539 / 647 |
| ACA Allertor 125 | 4:3 dual tone | 498 / 663 | 498 / 664 |
| Air-raid siren | - | 388-390 | 388 |
| Steamboat whistle | - | 159 | 156 |
| Vuvuzela | 235 | 236 | 235 |
| EAS attention signal | 853 + 960 | - | 853 + 960 |

A preset that has a reference shows a **Match to the real horn** table in the Sound generators panel: published, recorded and simulated frequency for every tone, with the error in cents, updating as the design is edited.

### Signal patterns

The Timeline editor can write a standard signal onto the timeline, which Play and Export WAV then perform: the grade-crossing sequence (long, long, short, long), two or three short blasts, a five-second prolonged blast, an eight-second attention tone, and for rotor sirens a steady alert and a wailing attack signal (`src/model/signalPatterns.ts`). Siren patterns are shortened excerpts of signals that run three to five minutes in service.

### Known limits

- The model is one-dimensional (plane or spherical wavefronts in the bore); higher-order duct modes and detailed bell directivity are not resolved.
- Lip-reed voices sound below the selected bore resonance: a few cents on wide-bore horns (vuvuzela, trombone), 30-110 cents on the trumpet, growing with the partial. The trumpet's resonances match its open notes; its sounded pitch is flat by that amount.
- Train-horn spectra are brighter than before but still fall off faster above the 6th harmonic than the recordings, which stay within about 12 dB out to the 15th.
- A stopped whistle pipe sounds almost only odd harmonics; the steamboat recording has a second harmonic 8 dB down that the model does not produce.
- The trombone and vuvuzela are single flaring tubes: the note they are cut for is right, higher partials run sharp.
- Recordings of individual horns stray 40-100 cents from the catalogue notes. Presets follow the published notes where they exist.
- Diaphragm horns need the diaphragm tuned near the bell ("size and tension the diaphragm to suit the bell" does this automatically); a badly mismatched diaphragm squeals or stalls, as on a real horn.
- Steam whistles use an effective low-speed jet rather than a choked compressible steam jet.
- Loudness is normalised for playback; the true level is shown as dB SPL at 1 m.

## Calibration recordings

The recordings under `public/calibration-samples` are third-party reference material with their own licenses and attribution requirements. They are not covered by HornSim's MIT License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the per-recording provenance in `public/calibration-samples/index.json` and `src/audio/spectralReference.ts` before redistributing them.

## Contributing

I am open to bug fixes and pull requests from the community. If you find a problem or have a suggestion, please open an issue or pull request—I am very happy to review it and include community improvements that fit the project.

Please make changes on a topic branch and submit them through a pull request. The `main` branch is intended to accept community changes only through reviewed pull requests.

## License

HornSim's original source code and documentation are licensed under the [MIT License](LICENSE). Within the MIT License's very broad permissions, you are free to use, copy, modify, merge, publish, distribute, sublicense, sell, or otherwise build on this work for personal or commercial purposes.

The MIT License requires copies and substantial portions to retain its copyright and permission notice. Beyond that legal notice requirement, if you use or adapt my work, I ask that you credit Kalani Helekunihi and link back to the [HornSim repository](https://github.com/AM-Guru/hornsim) when practical.

The bundled calibration recordings retain their separate terms. Their notices are preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and must remain with distributions containing those assets.
