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

## Calibration recordings

The recordings under `public/calibration-samples` are third-party reference material with their own licenses and attribution requirements. They are not covered by HornSim's MIT License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and the per-recording provenance in `public/calibration-samples/index.json` and `src/audio/spectralReference.ts` before redistributing them.

## Contributing

I am open to bug fixes and pull requests from the community. If you find a problem or have a suggestion, please open an issue or pull request—I am very happy to review it and include community improvements that fit the project.

Please make changes on a topic branch and submit them through a pull request. The `main` branch is intended to accept community changes only through reviewed pull requests.

## License

HornSim's original source code and documentation are licensed under the [MIT License](LICENSE). Within the MIT License's very broad permissions, you are free to use, copy, modify, merge, publish, distribute, sublicense, sell, or otherwise build on this work for personal or commercial purposes.

The MIT License requires copies and substantial portions to retain its copyright and permission notice. Beyond that legal notice requirement, if you use or adapt my work, I ask that you credit Kalani Helekunihi and link back to the [HornSim repository](https://github.com/AM-Guru/hornsim) when practical.

The bundled calibration recordings retain their separate terms. Their notices are preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and must remain with distributions containing those assets.
