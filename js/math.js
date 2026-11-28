/* === МАТЕМАТИЧЕСКОЕ ЯДРО: ТОЧНЫЕ ДРОБИ BigInt И КОМПЛЕКСНЫЕ ЧИСЛА { re, im } === */

export const BASE = 11n;
export const DEC_BASE = 10n;
export const MAX_DIGITS = 40;
export const FACTOR_LIMIT = 10n ** 15n;

export function gcd(a, b) {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const r = x % y;
    x = y;
    y = r;
  }
  return x;
}

export function frac(num, den = 1n, approx = false) {
  if (den === 0n) throw Error('Div0');
  if (den < 0n) {
    num = -num;
    den = -den;
  }
  const d = gcd(num, den) || 1n;
  return { num: num / d, den: den / d, approx };
}

export const ZERO = frac(0n);
export const ONE = frac(1n);

export const add = (a, b) => frac(a.num * b.den + b.num * a.den, a.den * b.den, a.approx || b.approx);
export const sub = (a, b) => frac(a.num * b.den - b.num * a.den, a.den * b.den, a.approx || b.approx);
export const mul = (a, b) => frac(a.num * b.num, a.den * b.den, a.approx || b.approx);
export const neg = (a) => frac(-a.num, a.den, a.approx);
export const div = (a, b) => {
  if (b.num === 0n) throw Error('Div0');
  return frac(a.num * b.den, a.den * b.num, a.approx || b.approx);
};

export function intPow(base, exp) {
  if (exp === 0n) return ONE;
  if (base.num === 0n) {
    if (exp < 0n) throw Error('0^neg');
    return frac(0n, 1n, base.approx);
  }
  if (base.num === 1n && base.den === 1n) return frac(1n, 1n, base.approx);
  if (base.num === -1n && base.den === 1n) return frac(exp % 2n === 0n ? 1n : -1n, 1n, base.approx);
  if (exp < 0n) return div(ONE, intPow(base, -exp));
  const bits = (base.num.toString(2).length + base.den.toString(2).length) * Number(exp);
  if (exp > 20000n || bits > 400000) throw Error('Overflow');
  return frac(base.num ** exp, base.den ** exp, base.approx);
}

export function intRoot(val, deg) {
  if (val < 2n) return val;
  let g = 1n << BigInt(Math.ceil(val.toString(2).length / Number(deg)));
  while (true) {
    const next = ((deg - 1n) * g + val / (g ** (deg - 1n))) / deg;
    if (next >= g) return g;
    g = next;
  }
}

export function fracRoot(val, deg) {
  if (deg === 1n) return val;
  if (val.num < 0n && deg % 2n === 0n) throw Error('Root<0');
  const isNeg = val.num < 0n;
  const absN = isNeg ? -val.num : val.num;
  const rN = intRoot(absN, deg);
  const rD = intRoot(val.den, deg);
  let res;
  if (rN ** deg === absN && rD ** deg === val.den) {
    res = frac(rN, rD, val.approx);
  } else {
    if (deg > 200n) throw Error('Deg');
    const gap = Math.max(0, val.den.toString(2).length - absN.toString(2).length);
    const scale = BASE ** BigInt(Math.max(30, Math.ceil(gap / (Number(deg) * Math.log2(11))) + 30));
    res = frac(intRoot((absN * (scale ** deg)) / val.den, deg), scale, true);
  }
  return isNeg ? neg(res) : res;
}

export const bigIntScaled = (v) => {
  const b = v.toString(2).length;
  return b <= 53 ? { m: Number(v), e: 0 } : { m: Number(v >> BigInt(b - 53)), e: b - 53 };
};

export function log2Frac(v) {
  const n = bigIntScaled(v.num);
  const d = bigIntScaled(v.den);
  return Math.log2(n.m / d.m) + (n.e - d.e);
}

export function approxPow(base, exp) {
  const absEN = exp.num < 0n ? -exp.num : exp.num;
  if (base.num < 0n && exp.den % 2n === 0n) throw Error('Pow');
  const negRes = base.num < 0n && (absEN % 2n === 1n);
  const absB = base.num < 0n ? -base.num : base.num;
  const eN = bigIntScaled(absEN);
  const eD = bigIntScaled(exp.den);
  const log2B = log2Frac({ num: absB, den: base.den });
  const absE = (eN.m / eD.m) * (2 ** (eN.e - eD.e));
  const log11 = ((exp.num < 0n ? -absE : absE) * log2B) / Math.log2(11);
  if (!Number.isFinite(log11) || Math.abs(log11) > 10000) throw Error('Range');
  const ord = Math.floor(log11);
  const scale = BASE ** 12n;
  const mant = BigInt(Math.round((11 ** (log11 - ord)) * Number(scale)));
  const res = ord >= 0
    ? frac(mant * (BASE ** BigInt(ord)), scale, true)
    : frac(mant, scale * (BASE ** BigInt(-ord)), true);
  return negRes ? neg(res) : res;
}

export function power(base, exp) {
  if (exp.num === 0n) return ONE;
  if (base.num === 0n) {
    if (exp.num < 0n) throw Error('0^neg');
    return frac(0n, 1n, base.approx);
  }
  if (base.num === 1n && base.den === 1n) return frac(1n, 1n, base.approx);
  if (exp.den === 1n) return intPow(base, exp.num);
  if (base.num === -1n && base.den === 1n) {
    if (exp.den % 2n === 0n) throw Error('(-1)^even');
    return frac(exp.num % 2n === 0n ? 1n : -1n, 1n, base.approx);
  }
  const absEN = exp.num < 0n ? -exp.num : exp.num;
  const bits = (base.num.toString(2).length + base.den.toString(2).length) * Number(absEN);
  if (exp.den <= 200n && absEN <= 200n && bits <= 400000) {
    const r = fracRoot(intPow(base, absEN), exp.den);
    return exp.num < 0n ? div(ONE, r) : r;
  }
  return approxPow(base, exp);
}

export function factorial(v) {
  if (v.den !== 1n || v.num < 0n || v.num > 3000n) throw Error('Fact');
  let r = 1n;
  for (let i = 2n; i <= v.num; i++) r *= i;
  return frac(r, 1n, v.approx);
}

/* ---- Комплексная надстройка { re, im } ---- */
export const cx = (re, im = ZERO) => (
  im.num === 0n && im.approx
    ? { re: re.approx ? re : { num: re.num, den: re.den, approx: true }, im: ZERO }
    : { re, im }
);
export const CZERO = cx(ZERO);
export const CONE = cx(ONE);
export const CI = cx(ZERO, ONE);

export const isReal = (z) => z.im.num === 0n;
export const cApprox = (z) => z.re.approx || z.im.approx;
export const cAdd = (a, b) => cx(add(a.re, b.re), add(a.im, b.im));
export const cSub = (a, b) => cx(sub(a.re, b.re), sub(a.im, b.im));
/* Вещественная часть, мнимая часть и сопряжённое: точные, без приближений */
export const cRe = (z) => cx(z.re);
export const cIm = (z) => cx(z.im);
export const cConj = (z) => cx(z.re, neg(z.im));
export const cNeg = (a) => cx(neg(a.re), neg(a.im));
export const cMul = (a, b) => cx(
  sub(mul(a.re, b.re), mul(a.im, b.im)),
  add(mul(a.re, b.im), mul(a.im, b.re))
);

export function cDiv(a, b) {
  if (isReal(b)) {
    if (b.re.num === 0n) throw Error('Div0');
    return cx(div(a.re, b.re), div(a.im, b.re));
  }
  const d2 = add(mul(b.re, b.re), mul(b.im, b.im));
  return cx(
    div(add(mul(a.re, b.re), mul(a.im, b.im)), d2),
    div(sub(mul(a.im, b.re), mul(a.re, b.im)), d2)
  );
}

export function cModulus(z) {
  if (isReal(z)) return cx(z.re.num < 0n ? neg(z.re) : z.re);
  if (z.re.num === 0n) return cx(z.im.num < 0n ? neg(z.im) : z.im);
  return cx(fracRoot(add(mul(z.re, z.re), mul(z.im, z.im)), 2n));
}

export function cSqrt(z) {
  if (isReal(z)) {
    return z.re.num >= 0n ? cx(fracRoot(z.re, 2n)) : cx(ZERO, fracRoot(neg(z.re), 2n));
  }
  const r = cModulus(z).re;
  const two = frac(2n);
  const p = div(add(r, z.re), two);
  const m = div(sub(r, z.re), two);
  const u = fracRoot(p.num < 0n ? ZERO : p, 2n);
  let v = fracRoot(m.num < 0n ? ZERO : m, 2n);
  if (z.im.num < 0n) v = neg(v);
  return cx(u, v);
}

export function cIntPow(z, exp) {
  if (exp === 0n) return CONE;
  if (exp < 0n) return cDiv(CONE, cIntPow(z, -exp));
  if (isReal(z)) return cx(intPow(z.re, exp));
  if (exp > 200n) throw Error('Overflow');
  let res = CONE;
  let base = z;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) res = cMul(res, base);
    e >>= 1n;
    if (e > 0n) {
      if (base.re.num.toString(2).length + base.im.num.toString(2).length > 200000) throw Error('Overflow');
      base = cMul(base, base);
    }
  }
  return res;
}

export function cPower(base, exp) {
  if (!isReal(exp)) throw Error('Complex exp');
  if (exp.re.den === 1n) return cIntPow(base, exp.re.num);
  if (!isReal(base)) {
    if (exp.re.den === 2n && exp.re.num >= -200n && exp.re.num <= 200n) {
      return cIntPow(cSqrt(base), exp.re.num);
    }
    throw Error('Complex power');
  }
  if (base.re.num < 0n && exp.re.den === 2n && exp.re.num >= -200n && exp.re.num <= 200n) {
    return cIntPow(cSqrt(base), exp.re.num);
  }
  return cx(power(base.re, exp.re));
}

export function reqReal(z) {
  if (!isReal(z)) throw Error('Real only');
  return z.im.approx && !z.re.approx ? frac(z.re.num, z.re.den, true) : z.re;
}

export const cFactorial = (z) => cx(factorial(reqReal(z)));

/* ---- Инженерные функции, тригонометрия и комплексный аргумент ---- */
export function toFloat(v) {
  const n = bigIntScaled(v.num < 0n ? -v.num : v.num);
  const d = bigIntScaled(v.den);
  const r = (n.m / d.m) * (2 ** (n.e - d.e));
  return v.num < 0n ? -r : r;
}

export function fractionFromFloat(x) {
  if (!Number.isFinite(x)) throw Error('Inf');
  if (x === 0) return ZERO;
  const abs = Math.abs(x);
  const ord = Math.floor(Math.log(abs) / Math.log(11));
  if (Math.abs(ord) > 350) throw Error('Range');
  const scale = BASE ** 14n;
  const norm = ord < -280
    ? (abs * (11 ** 280)) / (11 ** (ord + 280))
    : ord > 280
      ? (abs / (11 ** 280)) / (11 ** (ord - 280))
      : abs / (11 ** ord);
  const scaled = BigInt(Math.round(norm * Number(scale)));
  const r = ord >= 0
    ? frac(scaled * (BASE ** BigInt(ord)), scale, true)
    : frac(scaled, scale * (BASE ** BigInt(-ord)), true);
  return x < 0 ? neg(r) : r;
}

export const PI = cx(fractionFromFloat(Math.PI));

export function snapSimple(res) {
  if (Math.abs(res) > 1e12) return null;
  for (let den = 1; den <= 12; den++) {
    const num = Math.round(res * den);
    if (Math.abs(res * den - num) < 1e-13) return frac(BigInt(num), BigInt(den));
  }
  return null;
}

function liftRealFloat(fn, { angleIn = false, angleOut = false, snap = false, exactAtZero = null, exactAtOne = null, getCircle = null } = {}) {
  return (z) => {
    const v = reqReal(z);
    if (exactAtZero !== null && v.num === 0n) return cx(frac(exactAtZero, 1n, v.approx));
    if (exactAtOne !== null && v.num === v.den && v.num > 0n) return cx(frac(exactAtOne, 1n, v.approx));
    const circle = getCircle ? getCircle() : null;
    const rawIn = angleIn && circle ? (toFloat(v) * 2 * Math.PI) / circle : toFloat(v);
    const raw = fn(rawIn);
    const res = angleOut && circle ? (raw * circle) / (2 * Math.PI) : raw;
    if (!Number.isFinite(res)) throw Error('Domain');
    if (snap && circle && !v.approx) {
      const s = snapSimple(res);
      if (s) return cx(s);
    }
    return cx(fractionFromFloat(res));
  };
}

export const naturalLog = liftRealFloat(Math.log, { exactAtOne: 0n });
export const exponent = liftRealFloat(Math.exp, { exactAtZero: 1n });

export function createTrig(getCircle) {
  const toRad = (a) => {
    const c = getCircle();
    return c ? (a * 2 * Math.PI) / c : a;
  };
  const fromRad = (r) => {
    const c = getCircle();
    return c ? (r * c) / (2 * Math.PI) : r;
  };

  const sine = liftRealFloat(Math.sin, { angleIn: true, snap: true, exactAtZero: 0n, getCircle });
  const cosine = liftRealFloat(Math.cos, { angleIn: true, snap: true, exactAtZero: 1n, getCircle });
  const tanRaw = liftRealFloat(Math.tan, { angleIn: true, snap: true, exactAtZero: 0n, getCircle });
  const arcSine = liftRealFloat(Math.asin, { angleOut: true, snap: true, exactAtZero: 0n, getCircle });
  const arcCosine = liftRealFloat(Math.acos, { angleOut: true, snap: true, exactAtOne: 0n, getCircle });
  const arcTangent = liftRealFloat(Math.atan, { angleOut: true, snap: true, exactAtZero: 0n, getCircle });

  function tangent(z) {
    if (Math.abs(Math.cos(toRad(toFloat(reqReal(z))))) < 1e-12) throw Error('Tan');
    return tanRaw(z);
  }

  /* Аргумент (угол) комплексного числа в текущей единице угла (440° или РАД) */
  function cArg(z) {
    if (z.re.num === 0n && z.im.num === 0n) throw Error('Arg 0');
    const c = getCircle();
    if (isReal(z)) {
      if (z.re.num > 0n) return CZERO;
      return c ? cx(frac(BigInt(c / 2), 1n, z.re.approx)) : cx(frac(PI.re.num, PI.re.den, true));
    }
    if (z.re.num === 0n) {
      const s = z.im.num > 0n ? 1n : -1n;
      return c ? cx(frac(s * BigInt(c / 4), 1n, z.im.approx)) : cx(frac(s * PI.re.num, PI.re.den * 2n, true));
    }
    const nR = bigIntScaled(z.re.num < 0n ? -z.re.num : z.re.num);
    const dR = bigIntScaled(z.re.den);
    const nI = bigIntScaled(z.im.num < 0n ? -z.im.num : z.im.num);
    const dI = bigIntScaled(z.im.den);
    const eR = nR.e - dR.e;
    const eI = nI.e - dI.e;
    const eMax = Math.max(eR, eI);
    const x = (z.re.num < 0n ? -1 : 1) * (nR.m / dR.m) * (2 ** (eR - eMax));
    const y = (z.im.num < 0n ? -1 : 1) * (nI.m / dI.m) * (2 ** (eI - eMax));
    const res = fromRad(Math.atan2(y, x));
    if (!Number.isFinite(res)) throw Error('Domain');
    if (res === 0) return cx(frac(0n, 1n, true));
    if (c && !cApprox(z)) {
      const s = snapSimple(res);
      const half = s ? s.den * BigInt(c / 2) : 0n;
      if (s && s.num !== 0n && s.num !== half && s.num !== -half) return cx(s);
    }
    return cx(fractionFromFloat(res));
  }

  return { sine, cosine, tangent, arcSine, arcCosine, arcTangent, cArg };
}

export function floorReal(v) {
  let w = v.num / v.den;
  if (v.num % v.den < 0n) w -= 1n;
  return frac(w, 1n, v.approx);
}

export const floorCx = (z) => cx(floorReal(reqReal(z)));
export const fracPartCx = (z) => {
  const v = reqReal(z);
  return cx(sub(v, floorReal(v)));
};
export const modulo = (l, r) => {
  const a = reqReal(l);
  const b = reqReal(r);
  return cx(sub(a, mul(b, floorReal(div(a, b)))));
};

export function logBase(baseZ, valZ) {
  const base = reqReal(baseZ);
  const val = reqReal(valZ);
  if (base.num <= 0n || val.num <= 0n || (base.num === 1n && base.den === 1n)) throw Error('Log');
  if (val.num === val.den) return cx(frac(0n, 1n, base.approx || val.approx));
  const d = log2Frac(base);
  if (d === 0) throw Error('Log');
  const res = log2Frac(val) / d;
  if (!Number.isFinite(res)) throw Error('Log');
  if (!base.approx && !val.approx) {
    const n = Math.round(res);
    if (Math.abs(res - n) < 1e-9 && Math.abs(n) <= 1000) {
      const chk = intPow(base, BigInt(n));
      if (chk.num === val.num && chk.den === val.den) return cx(frac(BigInt(n)));
    }
  }
  return cx(fractionFromFloat(res));
}

export function calc(l, op, r) {
  switch (op) {
    case '+': return cAdd(l, r);
    case '-': return cSub(l, r);
    case '*': return cMul(l, r);
    case '/': return cDiv(l, r);
    case '^': return cPower(l, r);
    case 'r': return cPower(l, cDiv(CONE, r));
    case 'log': return logBase(r, l);
    case 'mod': return modulo(l, r);
    default: return r;
  }
}

/* ---- Разложение на простые множители ---- */
export function primeFactorsOf(n) {
  const found = new Map();
  let m = Number(n);
  const take = (p) => {
    while (m % p === 0) {
      m /= p;
      found.set(BigInt(p), (found.get(BigInt(p)) || 0n) + 1n);
    }
  };
  take(2);
  take(3);
  for (let p = 5; p * p <= m; p += 6) {
    take(p);
    take(p + 2);
  }
  if (m > 1) found.set(BigInt(m), (found.get(BigInt(m)) || 0n) + 1n);
  return found;
}

export function factorizeValue(z) {
  if (!isReal(z)) throw Error('Real only');
  const { num, den, approx } = reqReal(z);
  if (approx) throw Error('Factor approx');
  if (num === 0n) throw Error('Factor zero');
  const abs = num < 0n ? -num : num;
  if (abs > FACTOR_LIMIT || den > FACTOR_LIMIT) throw Error('Factor big');
  const terms = new Map();
  if (abs > 1n) for (const [p, e] of primeFactorsOf(abs)) terms.set(p, e);
  if (den > 1n) for (const [p, e] of primeFactorsOf(den)) terms.set(p, -e);
  return { negative: num < 0n, terms: [...terms].sort((a, b) => (a[0] < b[0] ? -1 : 1)) };
}

/* ---- Статистика ---- */
export const cmpFrac = (a, b) => {
  const l = a.num * b.den;
  const r = b.num * a.den;
  return l < r ? -1 : l > r ? 1 : 0;
};

function reqStat(data, min) {
  if (data.length < min) throw Error('Stat');
  return data;
}

export function statMean(data) {
  const d = reqStat(data, 1);
  return cDiv(d.reduce((t, x) => cAdd(t, x), CZERO), cx(frac(BigInt(d.length))));
}

export function statMedian(data) {
  const s = reqStat(data, 1).map(reqReal).sort(cmpFrac);
  const m = Math.floor(s.length / 2);
  return cx(s.length % 2 ? s[m] : div(add(s[m - 1], s[m]), frac(2n)));
}

export function statDev(data, sample) {
  const d = reqStat(data, sample ? 2 : 1).map(reqReal);
  const mean = reqReal(statMean(data));
  const ss = d.reduce((t, x) => {
    const df = sub(x, mean);
    return add(t, mul(df, df));
  }, ZERO);
  return cx(fracRoot(div(ss, frac(BigInt(sample ? d.length - 1 : d.length))), 2n));
}