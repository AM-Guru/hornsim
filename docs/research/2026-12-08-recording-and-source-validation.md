# Recording and Source Validation of the Presets

This note records what was checked when the presets were compared with published data and with the recordings under `public/calibration-samples`, what was changed as a result, and what remains approximate.

## Method

- Recordings were measured with `scripts/analyze-recordings.py`: mono 44.1 kHz decode, 8192-point Hann STFT, average of the loudest 40% of frames, peaks refined by parabolic interpolation. Steady tones resolve to about 1 Hz.
- Published notes were taken from the sources listed at the end.
- The physical engine was run on each preset and the pitch it settles on was compared with both. The comparison is codified in `src/physics/realWorldReferences.ts` and enforced by `src/physics/realWorldReferences.test.ts`.

## Train horns

| Horn | Published notes (Hz) | Recording (Hz) | Recording vs published | Model after correction (Hz) |
| --- | --- | --- | --- | --- |
| Nathan K5LA | D#4 F#4 G#4 B4 D#5 (311, 370, 415, 494, 622) | 321, 388, 434, 518, 642 | +54 to +83 cents | 311.0, 370.1, 416.3, 494.8, 623.4 |
| Nathan K3LA | 311, 370, 494 | none | - | 311.0, 370.1, 494.2 |
| Nathan K3H | 311, 370, 466 | none | - | 311.0, 370.1, 466.3 |
| Nathan K5H | D#4 F#4 A#4 C5 D#5 | none | - | 311.0, 370.1, 466.3, 524.9, 623.4 |
| Nathan P5 (original) | C#4 E4 G4 A4 C#5 (277, 330, 392, 440, 554) | 270, 315, 371, 430, 522 | -40 to -104 cents | 277.2, 328.7, 392.6, 441.1, 555.6 |
| Nathan M5 | same chord as the original P5 | 286, 334, 389, 464, 569 | -13 to +92 cents | as P5 |
| Leslie RS-3L / S3L | 255, 311, 440 | 263, 321, 455 | +53 to +58 cents | 254.5, 311.0, 441.5 |
| Leslie S5T | not found | 263, 320, 371, 445, 559 | - | 254.5, 311.0, 370.1, 441.1, 555.6 |
| Leslie A-200 | not found | 154 | - | 155.1 |
| Wabco E2 | not found | 151 | - | 151.3 |

Findings:

- Individual horns stray 40-100 cents from the catalogue. The K5LA and Leslie recordings are uniformly about 3% sharp; the P5 recording is flat. Presets follow the published notes; the recording column is shown alongside in the app.
- Corrected presets: P5 and M5 were on a different chord (now C#-E-G-A-C#); K3H had a B instead of A#; the Leslie low bell is 255 Hz, between B and C; the Wabco E2 is a single 151 Hz bell, not two.
- Irvine's table gives a later P5 casting as D, F, G#, A, C. The preset keeps the original tuning and says so.
- K5HL and K5LLA have no published table in the sources reached; they remain engineering estimates.
- Level: a K5LA in the model totals 128 dB SPL at 1 m (about 98 dB at 100 ft by spherical spreading). US rules require 96-110 dB(A) at 100 ft.
- Spectrum: the A-200 recording has harmonics 2-4 at -8, -9, -12 dB and harmonics 8-15 still within 8-12 dB of the fundamental. The model gives -7 (h1), 0 (h2), -12, -7, -14, -13, -17, -17, -20, -19 dB for harmonics 1-10: the right character, but it falls off faster above the 6th.

## Sirens

| Siren | Known design | Recording (Hz) | Preset |
| --- | --- | --- | --- |
| Federal Thunderbolt 1003 | dual tone, 6:5 | 540, 648 (sum tone 1187 at -6 dB) | 5 and 6 ports, 539 / 647 Hz |
| ACA Allertor 125 | dual tone, 12:9 ports | 498, 663 | 9 and 12 ports at 3318 rpm, 498 / 664 Hz |
| Federal SD-10 | dual tone, 12:9 ports | none | 9 and 12 ports at 3450 rpm, 518 / 690 Hz |
| Air-raid siren (generic) | single tone | 388 (China), 389 (Ukraine) | 8 ports at 2910 rpm, 388 Hz |
| Wartime siren | single tone near 400 Hz | 398 (2.2 s Luftschutzsirene clip) | 9 ports at 2670 rpm, 400.5 Hz |

The previous presets had the generic siren at 12 ports and the wartime siren near 100 Hz; both contradicted the recordings.

## Whistles and instruments

| Instrument | Known | Recording | Model |
| --- | --- | --- | --- |
| Steamboat whistle | stopped quarter-wave pipe | 159 Hz, h2 -8 dB, h3 -21 dB | 155.8 Hz, odd harmonics only |
| Vuvuzela | about 235 Hz (B flat 3), 65 cm | 236 Hz, harmonics 0, 0, -8, -4 dB | 234.8 Hz, harmonics 0, -7, -21, -24 dB, 109 dB at 1 m |
| B flat trumpet | 1.48 m of tubing; open notes 233, 349, 466, 587, 698 Hz | 233, 349, 466, 588, 698 | resonances 231, 348, 459, 576, 683; sounded B flat 3 at 224 |
| Tenor trombone | 2.7 m of tubing; second partial B flat 2 | not a held open note | 116.1 Hz |

Remaining gaps, stated plainly:

- The stopped-pipe whistle does not reproduce the second harmonic the recording shows.
- The vuvuzela is duller and about 10 dB quieter than the 120 dB(A) at 1 m reported for a hard-blown instrument.
- The lip model sounds the trumpet 30-110 cents under its resonances. The resonances themselves agree with the open notes to within 37 cents.

## Alert tones

- Emergency Alert System attention signal: 853 Hz and 960 Hz together, 8-25 seconds. The preset plays exactly these.
- NOAA Weather Radio warning alarm: a single 1050 Hz tone. Added as a preset.

## Engine changes made from this comparison

- Diaphragm feed orifice enlarged (x1.7) and the wave-steepening rate calibrated (x3) to bring horn level and upper harmonics toward the recordings.
- Bell tuning uses damped steps (it could oscillate between two coupled resonances and stop 28 cents off) and then trims by the pitch the simulated horn actually sounds.
- Vuvuzela and trombone are cut so the lips sound B flat 3 and B flat 2.

## Sources

- T. Irvine, "Train Horn Acoustics", Vibrationdata newsletter, June 2003: https://www.vibrationdata.com/Newsletters/June2003_NL.pdf
- Train horn (levels and supply pressure): https://en.wikipedia.org/wiki/Train_horn
- Thunderbolt siren: https://en.wikipedia.org/wiki/Thunderbolt_(siren)
- Civil defense siren (signal types and timings): https://en.wikipedia.org/wiki/Civil_defense_siren
- Emergency Alert System: https://en.wikipedia.org/wiki/Emergency_Alert_System
- NOAA Weather Radio: https://en.wikipedia.org/wiki/NOAA_Weather_Radio
- Vuvuzela: https://en.wikipedia.org/wiki/Vuvuzela
- Trumpet: https://en.wikipedia.org/wiki/Trumpet
- Trombone: https://en.wikipedia.org/wiki/Trombone
- Steam whistle: https://en.wikipedia.org/wiki/Steam_whistle
- Recordings: see `public/calibration-samples/index.json` for per-file provenance and licences.
