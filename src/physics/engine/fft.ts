// Radix-2 complex FFT used to turn the frequency-domain bore solution
// (reflectance and radiation transfer) into time-domain impulse responses.
// Forward transform uses e^{-jwt}; the inverse scales by 1/N.
export function fftInPlace(re: Float64Array, im: Float64Array, inverse = false): void {
  const n = re.length;
  if (n !== im.length || (n & (n - 1)) !== 0) throw new Error("FFT size must be a power of two.");
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const theta = (sign * 2 * Math.PI) / size;
    const wpr = Math.cos(theta);
    const wpi = Math.sin(theta);
    for (let start = 0; start < n; start += size) {
      let wr = 1;
      let wi = 0;
      for (let k = 0; k < half; k += 1) {
        const a = start + k;
        const b = a + half;
        const xr = re[b] * wr - im[b] * wi;
        const xi = re[b] * wi + im[b] * wr;
        re[b] = re[a] - xr;
        im[b] = im[a] - xi;
        re[a] += xr;
        im[a] += xi;
        const nextWr = wr * wpr - wi * wpi;
        wi = wr * wpi + wi * wpr;
        wr = nextWr;
      }
    }
  }
  if (inverse) {
    for (let i = 0; i < n; i += 1) {
      re[i] /= n;
      im[i] /= n;
    }
  }
}

// Real impulse response from a one-sided spectrum sampled at k * fs / n for
// k = 0..n/2 (Hermitian symmetry supplies the negative frequencies).
export function realImpulseFromHalfSpectrum(halfRe: Float64Array, halfIm: Float64Array, n: number): Float64Array {
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  const half = n >> 1;
  for (let k = 0; k <= half; k += 1) {
    re[k] = halfRe[k];
    im[k] = k === 0 || k === half ? 0 : halfIm[k];
  }
  for (let k = 1; k < half; k += 1) {
    re[n - k] = halfRe[k];
    im[n - k] = -halfIm[k];
  }
  fftInPlace(re, im, true);
  return re;
}

export function nextPowerOfTwo(value: number): number {
  let n = 1;
  while (n < value) n <<= 1;
  return n;
}
