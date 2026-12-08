// Special functions for the radiation impedance of a horn mouth.

// Bessel J0 / J1 (Abramowitz & Stegun 9.4 rational approximations).
export function besselJ0(x: number): number {
  const ax = Math.abs(x);
  if (ax < 8) {
    const y = x * x;
    const num = 57568490574.0 + y * (-13362590354.0 + y * (651619640.7 + y * (-11214424.18 + y * (77392.33017 + y * -184.9052456))));
    const den = 57568490411.0 + y * (1029532985.0 + y * (9494680.718 + y * (59272.64853 + y * (267.8532712 + y))));
    return num / den;
  }
  const z = 8 / ax;
  const y = z * z;
  const xx = ax - 0.785398164;
  const p = 1 + y * (-0.1098628627e-2 + y * (0.2734510407e-4 + y * (-0.2073370639e-5 + y * 0.2093887211e-6)));
  const q = -0.1562499995e-1 + y * (0.1430488765e-3 + y * (-0.6911147651e-5 + y * (0.7621095161e-6 - y * 0.934935152e-7)));
  return Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * p - z * Math.sin(xx) * q);
}

export function besselJ1(x: number): number {
  const ax = Math.abs(x);
  if (ax < 8) {
    const y = x * x;
    const num = x * (72362614232.0 + y * (-7895059235.0 + y * (242396853.1 + y * (-2972611.439 + y * (15704.4826 + y * -30.16036606)))));
    const den = 144725228442.0 + y * (2300535178.0 + y * (18583304.74 + y * (99447.43394 + y * (376.9991397 + y))));
    return num / den;
  }
  const z = 8 / ax;
  const y = z * z;
  const xx = ax - 2.356194491;
  const p = 1 + y * (0.183105e-2 + y * (-0.3516396496e-4 + y * (0.2457520174e-5 + y * -0.240337019e-6)));
  const q = 0.04687499995 + y * (-0.2002690873e-3 + y * (0.8449199096e-5 + y * (-0.88228987e-6 + y * 0.105787412e-6)));
  const value = Math.sqrt(0.636619772 / ax) * (Math.cos(xx) * p - z * Math.sin(xx) * q);
  return x < 0 ? -value : value;
}

// Struve H1 (Aarts & Janssen 2003 approximation, good to ~0.5% for all x).
export function struveH1(x: number): number {
  if (Math.abs(x) < 1e-6) return (2 * x * x) / (3 * Math.PI);
  return 2 / Math.PI - besselJ0(x) + ((16 / Math.PI - 5) * Math.sin(x)) / x + ((12 - 36 / Math.PI) * (1 - Math.cos(x))) / (x * x);
}

// Normalized radiation impedance (Z / (rho c / S)) of a circular opening of
// radius a at wavenumber k. `flanged` = 1 is a piston in an infinite baffle
// (exact Rayleigh result); 0 is a thin unflanged pipe (Levine-Schwinger low-ka
// limits: resistance (ka)^2/4 and end correction 0.6133a) blended smoothly
// into the same matched high-ka behavior. Valid for every ka, and passive.
export function radiationImpedanceNormalized(ka: number, flanged: number): { re: number; im: number } {
  const x = Math.max(ka, 1e-9);
  const two = 2 * x;
  const baffledRe = 1 - besselJ1(two) / x;
  const baffledIm = struveH1(two) / x;
  const weight = (x * x) / (1 + x * x);
  const f = Math.min(1, Math.max(0, flanged));
  const resistanceScale = 0.5 + 0.5 * weight;
  const reactanceScale = 0.6133 / 0.8488 + (1 - 0.6133 / 0.8488) * weight;
  return {
    re: Math.max(1e-9, baffledRe * (f + (1 - f) * resistanceScale)),
    im: baffledIm * (f + (1 - f) * reactanceScale)
  };
}

// Far-field pressure gain of a mouth relative to a free-space monopole of the
// same volume velocity: the on-axis level rises 6 dB as the mouth becomes large
// against the wavelength (it beams), and falls off-axis following the piston
// directivity 2 J1(ka sin t) / (ka sin t).
export function mouthDirectivityGain(ka: number, offAxisRadians: number): number {
  const beaming = 1 + (ka * ka) / (1 + ka * ka);
  const argument = ka * Math.sin(Math.min(Math.abs(offAxisRadians), Math.PI / 2));
  const directivity = argument < 1e-4 ? 1 : (2 * besselJ1(argument)) / argument;
  return beaming * Math.max(0.05, Math.abs(directivity));
}
