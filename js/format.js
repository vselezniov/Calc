import { BASE, DEC_BASE, neg, isReal, cApprox } from './math.js';

/* === 1. ВЕКТОРНЫЕ ГЛИФЫ (0..10; 6 = 7 на 180°, 10 = 9 на 180°) === */
const DIGIT_PATHS = [
  'M5 1C2.3 1 1.4 4 1.4 7C1.4 10 2.3 13 5 13C7.7 13 8.6 10 8.6 7C8.6 4 7.7 1 5 1Z',
  'M2 4C3.5 3.5 4.7 2.4 5.3 1V12.3M2.9 13H7.7',
  'M1.7 4C1.7 2 3.2 1 5 1C6.9 1 8.3 2.1 8.3 3.9C8.3 5.9 6.7 7.1 5.2 8.7C3.9 10.1 2.7 11.4 1.6 12.7C3.9 12.3 6.3 12.4 8.7 13',
  'M1.8 2.5C2.5 1.5 3.6 1 5 1C6.8 1 8 2 8 3.5C8 5.1 6.8 6.2 4.6 6.4C7 6.5 8.6 7.7 8.6 9.6C8.6 11.7 7 13 5 13C3.4 13 2.2 12.4 1.3 11.2',
  'M7 13V1L1.2 9.3H9.2M5.3 13H8.9',
  'M8.3 1H2.8L2.2 6.4C3 5.9 4 5.6 5 5.6C7.1 5.6 8.6 7.1 8.6 9.3C8.6 11.6 7 13 4.9 13C3.4 13 2.1 12.4 1.3 11.3',
  null,
  'M1.2 1.2H8.8C7.2 4.6 5.4 8.9 3.7 13',
  'M5 6.5C3 6.5 1.9 5.3 1.9 3.8C1.9 2.1 3.2 1 5 1C6.8 1 8.1 2.1 8.1 3.8C8.1 5.3 7 6.5 5 6.5C2.8 6.5 1.4 7.9 1.4 9.8C1.4 11.8 2.9 13 5 13C7.1 13 8.6 11.8 8.6 9.8C8.6 7.9 7.2 6.5 5 6.5Z',
  'M8.3 4.5C8.3 2.5 6.9 1 5 1C3.1 1 1.7 2.5 1.7 4.5C1.7 6.5 3.1 8 5 8C6.9 8 8.3 6.5 8.3 4.5C8.3 8.6 7.6 11.2 5.2 12.7C4 13.4 2.8 13.1 1.9 12.2',
  null,
];
const ROT_SRC = { 6: 7, 10: 9 };
const NIB_W = 1.9;
const NIB_A = (35 * Math.PI) / 180;
const NIB_N = 8;
const NIB_LINE = 0.42;

function drawWithNib(path) {
  let out = '';
  for (let i = 0; i <= NIB_N; i++) {
    const t = i / NIB_N - 0.5;
    out += '<path transform="translate(' + (t * NIB_W * Math.cos(NIB_A)).toFixed(2) + ' ' + (t * NIB_W * Math.sin(NIB_A)).toFixed(2) + ')" d="' + path + '"/>';
  }
  return out;
}

export const MINUS_GLYPH = '<svg class="glyph glyph-minus" viewBox="0 0 10 14"><path d="M1.4 7.2H8.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
export const DOT_GLYPH = '<svg class="glyph glyph-dot" viewBox="0 0 4 14"><circle cx="2" cy="12.1" r="1.1" fill="currentColor"/></svg>';
const svgCache = {};

export function svgDigit(d) {
  if (svgCache[d]) return svgCache[d];
  const src = ROT_SRC[d];
  const s = src === undefined
    ? drawWithNib(DIGIT_PATHS[d])
    : '<g transform="rotate(180 5 7)">' + drawWithNib(DIGIT_PATHS[src]) + '</g>';
  return (svgCache[d] = '<svg class="glyph" viewBox="0 0 10 14"><g fill="none" stroke="currentColor" stroke-width="' + NIB_LINE + '" stroke-linecap="round" stroke-linejoin="round">' + s + '</g></svg>');
}

/* === 2. ЗАПИСЬ ЧИСЛА (БАЗА 11 С A/L, 10 И КОМПЛЕКСНЫЙ ВИД) === */
const B11_HUGE = BASE ** 16n;
const B11_TINY = BASE ** 6n;
const B11_PLAIN_HUGE = BASE ** 100n;
const B11_PLAIN_TINY = BASE ** 10n;
const DEC_BASE_300 = DEC_BASE ** 300n;
const DEC_HUGE = DEC_BASE ** 30n;
const DEC_TINY = DEC_BASE ** 6n;
const DEC_PLAIN_TINY = DEC_BASE ** 50n;

export const b11Char = (d) => (d === 6 ? 'L' : d < 10 ? String(d) : 'A');

export function toB11Digits(v) {
  if (v === 0n) return [0];
  const d = [];
  for (let c = v; c > 0n; c /= BASE) d.push(Number(c % BASE));
  return d.reverse();
}

export const plainB11Int = (v) => toB11Digits(v).map(b11Char).join('');
export const renderB11Int = (v) => toB11Digits(v).map(svgDigit).join('');

function orderOfMag(num, den, base) {
  const r = Number(base);
  if (num >= den) return (num / den).toString(r).length - 1;
  const len = (den / num).toString(r).length;
  return num * (base ** BigInt(len - 1)) === den ? -(len - 1) : -len;
}

function scaleSci(absN, den, base) {
  const exp = orderOfMag(absN, den, base);
  return {
    exp,
    sN: exp >= 0 ? absN : absN * (base ** BigInt(-exp)),
    sD: exp >= 0 ? den * (base ** BigInt(exp)) : den,
  };
}

function expandFrac(rem, den, base, maxD, approx, sigStart = null) {
  const seen = new Map();
  const digits = [];
  let rep = -1;
  let sig = sigStart;
  while (rem > 0n && digits.length < maxD) {
    if (!approx && seen.has(rem)) {
      rep = seen.get(rem);
      break;
    }
    seen.set(rem, digits.length);
    rem *= base;
    const d = Number(rem / den);
    rem %= den;
    digits.push(d);
    if (sig !== null) {
      if (d !== 0 || sig > 0) sig++;
      if (sig >= 16 && digits.length >= 16) break;
    }
  }
  if (rep < 0 && !approx && rem > 0n && seen.has(rem)) rep = seen.get(rem);
  return { digits, rep, hasTail: rem > 0n };
}

const trimZeros = (a) => {
  while (a.length > 0 && a[a.length - 1] === 0) a.pop();
};

function formatB11Sci(isNeg, absN, den, approx) {
  const { exp, sN, sD } = scaleSci(absN, den, BASE);
  const lead = Number(sN / sD);
  const f = [];
  let rem = sN % sD;
  while (rem > 0n && f.length < 8) {
    rem *= BASE;
    f.push(Number(rem / sD));
    rem %= sD;
  }
  const trunc = approx || rem > 0n;
  trimZeros(f);
  const eHtml = (exp < 0 ? MINUS_GLYPH : '') + renderB11Int(BigInt(Math.abs(exp)));
  return (isNeg ? MINUS_GLYPH : '') + svgDigit(lead) + (f.length ? DOT_GLYPH + f.map(svgDigit).join('') : '') + (trunc ? '…' : '') +
    '<span class="scientific-exp">×' + svgDigit(1) + svgDigit(0) + '<sup>' + eHtml + '</sup></span>';
}

export function formatBase11Real(v) {
  if (v.num === 0n) return v.approx ? svgDigit(0) + '…' : svgDigit(0);
  const isNeg = v.num < 0n;
  const absN = isNeg ? -v.num : v.num;
  const den = v.den;
  if (absN >= den * B11_HUGE || absN * B11_TINY < den) return formatB11Sci(isNeg, absN, den, v.approx);
  const whole = absN / den;
  const rem = absN % den;
  const wDigits = toB11Digits(whole);
  const maxF = Math.max(2, 16 - wDigits.length) + (whole === 0n ? -orderOfMag(absN, den, BASE) - 1 : 0);
  let fHtml = '';
  let tail = '';
  if (rem > 0n) {
    const { digits, rep, hasTail } = expandFrac(rem, den, BASE, maxF, v.approx);
    if (rep >= 0) {
      fHtml = digits.slice(0, rep).map(svgDigit).join('') + '<span class="repeating-overline">' + digits.slice(rep).map(svgDigit).join('') + '</span>';
    } else {
      const trunc = v.approx || hasTail;
      if (trunc) trimZeros(digits);
      fHtml = digits.map(svgDigit).join('');
      if (trunc) tail = '…';
    }
  } else if (v.approx) {
    tail = '…';
  }
  return (isNeg ? MINUS_GLYPH : '') + wDigits.map(svgDigit).join('') + (fHtml ? DOT_GLYPH + fHtml : '') + tail;
}

export function formatBase11(z) {
  if (isReal(z)) return formatBase11Real(z.re);
  const imNeg = z.im.num < 0n;
  const absIm = imNeg ? neg(z.im) : z.im;
  const unit = absIm.num === 1n && absIm.den === 1n && !absIm.approx;
  const imHtml = (unit ? '' : formatBase11Real(absIm)) + '<span class="imag-unit">i</span>';
  if (z.re.num === 0n) return (imNeg ? MINUS_GLYPH : '') + imHtml;
  return formatBase11Real(z.re) + (imNeg ? ' ' + MINUS_GLYPH + ' ' : ' + ') + imHtml;
}

export function formatRealPlain11(v) {
  if (v.num === 0n) return '0';
  const negS = v.num < 0n ? '-' : '';
  const absN = v.num < 0n ? -v.num : v.num;
  const den = v.den;
  const whole = absN / den;
  if (whole >= B11_PLAIN_HUGE || absN * B11_PLAIN_TINY < den) {
    const { exp, sN, sD } = scaleSci(absN, den, BASE);
    const lead = Number(sN / sD);
    const f = [];
    let remS = sN % sD;
    while (remS > 0n && f.length < 24) {
      remS *= BASE;
      f.push(Number(remS / sD));
      remS %= sD;
    }
    trimZeros(f);
    const eStr = (exp < 0 ? '-' : '') + plainB11Int(BigInt(Math.abs(exp)));
    return negS + b11Char(lead) + (f.length ? '.' + f.map(b11Char).join('') : '') + '*10^(' + eStr + ')';
  }
  const wStr = plainB11Int(whole);
  const rem = absN % den;
  if (rem === 0n) return negS + wStr;
  const { digits, rep, hasTail } = expandFrac(rem, den, BASE, 36, v.approx);
  if (rep >= 0) {
    return negS + wStr + '.' + digits.slice(0, rep).map(b11Char).join('') + '(' + digits.slice(rep).map(b11Char).join('') + ')';
  }
  if (v.approx || hasTail) trimZeros(digits);
  return negS + wStr + (digits.length ? '.' + digits.map(b11Char).join('') : '');
}

export function formatBase11Plain(z) {
  if (isReal(z)) return formatRealPlain11(z.re);
  const imNeg = z.im.num < 0n;
  const absIm = imNeg ? neg(z.im) : z.im;
  const unit = absIm.num === 1n && absIm.den === 1n && !absIm.approx;
  const imS = (unit ? '' : formatRealPlain11(absIm)) + 'i';
  if (z.re.num === 0n) return (imNeg ? '-' : '') + imS;
  return formatRealPlain11(z.re) + (imNeg ? ' - ' : ' + ') + imS;
}

export function formatDecimalBody(v, full = false, plain = false) {
  if (v.num === 0n) return '0';
  const isNeg = v.num < 0n;
  const absN = isNeg ? -v.num : v.num;
  const den = v.den;
  const sign = isNeg ? '-' : '';
  const whole = absN / den;
  const useSci = !full
    ? (absN >= den * DEC_HUGE || absN * DEC_TINY < den)
    : (plain && (whole >= DEC_BASE_300 || (whole === 0n && absN * DEC_PLAIN_TINY < den)));
  if (useSci) {
    const maxSci = full ? 20 : 8;
    const { exp, sN, sD } = scaleSci(absN, den, DEC_BASE);
    const lead = sN / sD;
    const f = [];
    let remS = sN % sD;
    while (remS > 0n && f.length < maxSci) {
      remS *= DEC_BASE;
      f.push(Number(remS / sD));
      remS %= sD;
    }
    trimZeros(f);
    return sign + lead.toString() + (f.length ? '.' + f.join('') : '') + 'e' + (exp >= 0 ? '+' : '-') + Math.abs(exp);
  }
  const rem = absN % den;
  let wText = whole.toString();
  if (!plain && full && wText.length > 300) wText = wText.slice(0, 220) + '… (' + wText.length + ' цифр)';
  if (rem === 0n) return sign + wText;
  const maxF = full ? 80 : Math.max(4, Math.min(14, 24 - wText.length));
  const { digits, rep, hasTail } = expandFrac(rem, den, DEC_BASE, maxF, v.approx, full ? (whole > 0n ? 1 : 0) : null);
  let body;
  if (rep >= 0) {
    const p = digits.slice(rep).join('');
    body = sign + wText + '.' + digits.slice(0, rep).join('') + (plain ? '(' + p + ')' : '<span class="repeating-overline">' + p + '</span>');
  } else {
    const trunc = v.approx || hasTail;
    if (trunc) trimZeros(digits);
    body = sign + wText + (digits.length ? '.' + digits.join('') : '') + (trunc ? '…' : '');
  }
  if (!plain && full && !v.approx && den > 1n && absN.toString().length + den.toString().length <= 24) {
    return sign + absN + '/' + den + ' (' + body + ')';
  }
  return body;
}

export function formatComplexDec(z, full = false, plain = false) {
  const pref = cApprox(z) ? '≈ ' : '= ';
  if (isReal(z)) return pref + formatDecimalBody(z.re, full, plain);
  const imNeg = z.im.num < 0n;
  const absIm = imNeg ? neg(z.im) : z.im;
  const unit = absIm.num === 1n && absIm.den === 1n && !absIm.approx;
  const imS = (unit ? '' : formatDecimalBody(absIm, full, plain)) + 'i';
  if (z.re.num === 0n) return pref + (imNeg ? '-' : '') + imS;
  return pref + formatDecimalBody(z.re, full, plain) + (imNeg ? ' - ' : ' + ') + imS;
}

export const formatDecimal = (z, full = false) => formatComplexDec(z, full, false);
export const formatDecimalPlain = (z, full = false) => formatComplexDec(z, full, true);

/* Плоское представление чисел для копирования выражений (точное в обеих системах) */
export function formatPlainExprReal(v, base) {
  if (v.num === 0n) return '0';
  const sign = v.num < 0n ? '-' : '';
  const absN = v.num < 0n ? -v.num : v.num;
  if (!v.approx) {
    if (v.den === 1n) return sign + (base === 10 ? absN.toString() : plainB11Int(absN));
    if (absN.toString().length + v.den.toString().length <= 40) {
      const nS = base === 10 ? absN.toString() : plainB11Int(absN);
      const dS = base === 10 ? v.den.toString() : plainB11Int(v.den);
      return '(' + sign + nS + '/' + dS + ')';
    }
  }
  const s = base === 10 ? formatDecimalBody(v, true, true).replace(/…/g, '') : formatRealPlain11(v);
  return (v.num < 0n || s.includes('*')) ? '(' + s + ')' : s;
}

export function formatPlainExprVal(z, base) {
  if (isReal(z)) return formatPlainExprReal(z.re, base);
  const imNeg = z.im.num < 0n;
  const absIm = imNeg ? neg(z.im) : z.im;
  const unit = absIm.num === 1n && absIm.den === 1n && !absIm.approx;
  const imS = (unit ? '' : formatPlainExprReal(absIm, base)) + 'i';
  if (z.re.num === 0n) return imNeg ? '(-' + imS + ')' : imS;
  return '(' + formatPlainExprReal(z.re, base) + (imNeg ? ' - ' : ' + ') + imS + ')';
}

/* ---- Форматирование разложения на простые и точных дробей ---- */
export function formatFactorsHtml(f) {
  const sign = f.negative ? '−' : '';
  if (!f.terms.length) return sign + renderB11Int(1n);
  return sign + f.terms
    .map(([p, e]) => renderB11Int(p) + (e === 1n ? '' : '<sup>' + (e < 0n ? '−' : '') + renderB11Int(e < 0n ? -e : e) + '</sup>'))
    .join(' × ');
}

export function formatFactorsPlain(f, base) {
  const t = (n) => (base === 10 ? String(n) : plainB11Int(n));
  const sign = f.negative ? '-' : '';
  if (!f.terms.length) return sign + '1';
  return sign + f.terms
    .map(([p, e]) => (e === 1n ? t(p) : t(p) + '^' + (e < 0n ? '(-' + t(-e) + ')' : t(e))))
    .join('*');
}

export const fmtExactFrac10 = (v) => (v.den === 1n ? v.num.toString() : v.num + '/' + v.den);

export function formatExactComplex10(z) {
  if (isReal(z)) return fmtExactFrac10(z.re);
  const imNeg = z.im.num < 0n;
  const absIm = imNeg ? neg(z.im) : z.im;
  const unit = absIm.num === 1n && absIm.den === 1n;
  const imS = (unit ? '' : fmtExactFrac10(absIm)) + 'i';
  if (z.re.num === 0n) return (imNeg ? '-' : '') + imS;
  return fmtExactFrac10(z.re) + (imNeg ? '-' : '+') + imS;
}

/* ---- Вспомогательные шаблоны для HTML-текста ---- */
export function b11(pat) {
  let html = '';
  let open = false;
  for (const ch of pat) {
    if (ch === '[') {
      open = true;
      html += '<span class="repeating-overline">';
    } else if (ch === ']') {
      open = false;
      html += '</span>';
    } else if (ch >= '0' && ch <= '9') {
      html += svgDigit(Number(ch));
    } else if (ch === 'A') {
      html += svgDigit(10);
    } else if (ch === '.') {
      html += DOT_GLYPH;
    } else if (ch === '-') {
      html += MINUS_GLYPH;
    } else {
      html += ch;
    }
  }
  if (open) html += '</span>';
  return '<span class="b11">' + html + '</span>';
}

export const esc = (s) => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');