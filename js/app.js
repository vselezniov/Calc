import {
  BASE, MAX_DIGITS, frac, cx, CZERO, CONE, CI, PI,
  isReal, cApprox, cAdd, cSub, cRe, cIm, cConj, cNeg, cMul, cDiv,
  cModulus, cSqrt, cFactorial, createTrig, naturalLog, exponent,
  floorCx, fracPartCx, calc, factorizeValue,
  statMean, statMedian, statDev,
} from './math.js';
import {
  MINUS_GLYPH, DOT_GLYPH, svgDigit, renderB11Int,
  formatBase11, formatBase11Plain, formatDecimal, formatDecimalPlain,
  formatPlainExprVal, formatFactorsHtml, formatFactorsPlain, formatExactComplex10, esc,
} from './format.js';
import { parsePastedExpression, ERR_TEXT } from './parser.js';
import { LIB_CONST_LIST, MANUAL_TABS } from './data.js';

/* === 1. СОСТОЯНИЕ И ХРАНЕНИЕ КОНСТАНТ === */
/* Все нажатия меняют только state, а render() перерисовывает экран по state. */
const OP_SYM = { '+': '+', '-': '−', '*': '×', '/': '÷', '^': '^', r: 'ʸ√', log: 'logᵧ', mod: 'mod' };
const OP_PREC = { '+': 1, '-': 1, '*': 2, '/': 2, mod: 2, '^': 3, r: 3, log: 3 };
const loadMod = (k, m) => {
  try { return Number(localStorage.getItem(k) || 0) % m; } catch { return 0; }
};
const emptyTyped = () => ({ neg: false, whole: [], frac: [], dot: false });

function normalizeConstItem(c) {
  if (c && c.re && c.im) return c;
  return {
    name: c.name,
    note: c.note || '',
    re: { num: String(c.num || '0'), den: String(c.den || '1'), approx: Boolean(c.approx) },
    im: { num: '0', den: '1', approx: false },
  };
}

function loadConstantsState() {
  let fileData = { updatedAt: 0, items: [] };
  let localData = { updatedAt: 0, items: [] };
  try {
    const el = document.getElementById('saved-constants');
    if (el && el.textContent.trim()) {
      const p = JSON.parse(el.textContent);
      if (p && Array.isArray(p.items)) fileData = p;
    }
  } catch {}
  try {
    const raw = localStorage.getItem('k11_constants');
    if (raw) {
      const p = JSON.parse(raw);
      if (p && Array.isArray(p.items)) localData = p;
    }
  } catch {}
  const chosen = Number(localData.updatedAt || 0) > Number(fileData.updatedAt || 0) ? localData : fileData;
  return { updatedAt: Number(chosen.updatedAt || 0), items: chosen.items.map(normalizeConstItem) };
}

const initConst = loadConstantsState();

const state = {
  typed: emptyTyped(),
  isTyping: true,
  leftOp: null,
  pendingOp: null,
  repeatOp: null,
  repeatVal: null,
  shown: CZERO,
  lastAns: null,
  errMsg: '',
  isSecondOn: false,
  hasError: false,
  histHtml: '',
  hist10: '',
  hist11: '',
  exprHtml: '',
  expr10: '',
  expr11: '',
  minPrec: Infinity,
  hasOp: false,
  hasVal: false,
  opHtml: null,
  op10: null,
  op11: null,
  stack: [],
  memory: CZERO,
  statData: [],
  angleMode: loadMod('k11_angle_v2', 2),
  decMode: loadMod('k11_dec', 3),
  constants: initConst.items,
  constantsUpdatedAt: initConst.updatedAt,
};

function clearExprState() {
  state.leftOp = null;
  state.pendingOp = null;
  state.exprHtml = '';
  state.expr10 = '';
  state.expr11 = '';
  state.minPrec = Infinity;
  state.repeatOp = null;
  state.repeatVal = null;
  state.hasOp = false;
  state.hasVal = false;
  state.opHtml = null;
  state.op10 = null;
  state.op11 = null;
  state.histHtml = '';
  state.hist10 = '';
  state.hist11 = '';
}

function getTypedValue() {
  let n = 0n;
  let d = 1n;
  for (const x of state.typed.whole) n = n * BASE + BigInt(x);
  for (const x of state.typed.frac) {
    n = n * BASE + BigInt(x);
    d *= BASE;
  }
  return cx(frac(state.typed.neg ? -n : n, d));
}

const renderTypedHtml = () => (state.typed.neg ? MINUS_GLYPH : '') +
  (state.typed.whole.length ? state.typed.whole.map(svgDigit).join('') : svgDigit(0)) +
  (state.typed.dot ? DOT_GLYPH : '') +
  state.typed.frac.map(svgDigit).join('');

const getActiveValue = () => (state.isTyping ? getTypedValue() : state.shown);

function startFreshInput() {
  state.hasOp = false;
  state.hasVal = false;
  state.opHtml = null;
  state.op10 = null;
  state.op11 = null;
  state.histHtml = '';
  state.hist10 = '';
  state.hist11 = '';
  if (state.hasError) {
    state.hasError = false;
    clearExprState();
    state.typed = emptyTyped();
    state.isTyping = true;
    return;
  }
  if (!state.isTyping) {
    state.typed = emptyTyped();
    state.isTyping = true;
    state.repeatOp = null;
    state.repeatVal = null;
  }
}

/* === 2. ЕДИНИЦЫ УГЛА И ТРИГОНОМЕТРИЯ === */
const ANGLE_MODES = [
  { circle: 528, label: () => renderB11Int(528n) + '°' },
  { circle: null, label: () => 'РАД' },
];

const {
  sine,
  cosine,
  tangent,
  arcSine,
  arcCosine,
  arcTangent,
  cArg,
} = createTrig(() => ANGLE_MODES[state.angleMode].circle);

/* === 3. НАЖАТИЯ: КЛАВИШИ, МНИМАЯ ЕДИНИЦА i, АВТОСКОБКИ, ПАМЯТЬ === */
function pressDigit(d) {
  startFreshInput();
  if (state.typed.whole.length + state.typed.frac.length >= MAX_DIGITS) return;
  if (state.typed.dot) state.typed.frac.push(d);
  else if (state.typed.whole.length === 1 && state.typed.whole[0] === 0) state.typed.whole = [d];
  else state.typed.whole.push(d);
  render();
}

function pressDecimalPoint() {
  startFreshInput();
  state.typed.dot = true;
  render();
}

function pressBackspace() {
  if (state.hasError || !state.isTyping) return;
  state.histHtml = '';
  state.hist10 = '';
  state.hist11 = '';
  if (state.typed.frac.length > 0) state.typed.frac.pop();
  else if (state.typed.dot) state.typed.dot = false;
  else if (state.typed.whole.length > 0) state.typed.whole.pop();
  else if (state.typed.neg) state.typed.neg = false;
  render();
}

function pressNegate() {
  if (state.hasError) return;
  if (state.isTyping) {
    state.typed.neg = !state.typed.neg;
  } else if (state.pendingOp && !state.hasOp) {
    state.typed = { neg: true, whole: [], frac: [], dot: false };
    state.isTyping = true;
  } else {
    state.shown = cNeg(state.shown);
    state.repeatOp = null;
    state.repeatVal = null;
    state.histHtml = '';
    state.hist10 = '';
    state.hist11 = '';
    if (state.opHtml) {
      state.opHtml = state.opHtml.startsWith('−') ? state.opHtml.slice(1) : '−' + state.opHtml;
      if (state.op10) state.op10 = state.op10.startsWith('-') ? state.op10.slice(1) : '-' + state.op10;
      if (state.op11) state.op11 = state.op11.startsWith('-') ? state.op11.slice(1) : '-' + state.op11;
    }
  }
  render();
}

function pressClear() {
  clearExprState();
  state.stack = [];
  state.shown = CZERO;
  state.typed = emptyTyped();
  state.isTyping = true;
  state.hasError = false;
  render();
}

function pressImaginary() {
  if (state.hasError) return;
  if (state.isTyping) {
    const hasDigits = state.typed.whole.length > 0 || state.typed.dot;
    if (hasDigits) {
      enterConst(cx(frac(0n), getTypedValue().re), null);
      return;
    }
    if (state.typed.neg) {
      enterConst(cx(frac(0n), frac(-1n)), null);
      return;
    }
  }
  enterConst(CI, '<span class="imag-unit">i</span>', 'i', 'i');
}

function applyUnary(fn) {
  if (state.hasError) return;
  state.repeatOp = null;
  state.repeatVal = null;
  try {
    state.shown = fn(getActiveValue());
    state.isTyping = false;
    state.opHtml = null;
    state.op10 = null;
    state.op11 = null;
    state.hasOp = state.pendingOp !== null;
    state.hasVal = true;
    state.histHtml = '';
    state.hist10 = '';
    state.hist11 = '';
  } catch (e) {
    showError(e);
  }
  render();
}

const needBrackets = (lp, next) => lp < OP_PREC[next] || (lp === 3 && OP_PREC[next] === 3);
const leftExprHtml = (op) => (needBrackets(state.minPrec, op) ? '(' + state.exprHtml + ')' : state.exprHtml);
const leftExprPlain = (op, base) => {
  const s = base === 10 ? state.expr10 : state.expr11;
  return needBrackets(state.minPrec, op) ? '(' + s + ')' : s;
};

function curOpHtml(z) {
  if (state.opHtml && !state.isTyping) return state.opHtml;
  const s = formatBase11(z);
  return (z.re.num !== 0n && z.im.num !== 0n) ? '(' + s + ')' : s;
}

function curOpPlain(z, base) {
  if (state.opHtml && !state.isTyping) {
    const s = base === 10 ? state.op10 : state.op11;
    if (s) return s;
  }
  return formatPlainExprVal(z, base);
}

const formatBinaryHtml = (lHtml, op, rHtml) => (op === 'log' ? 'log<sub>' + rHtml + '</sub>(' + lHtml + ')' : lHtml + ' ' + OP_SYM[op] + ' ' + rHtml);

function formatBinaryPlain(l, op, r) {
  if (op === 'log') return 'log_' + (/[\s+\-*/^]/.test(r) ? '(' + r + ')' : r) + '(' + l + ')';
  if (op === 'r') return l + ' ^ (1 / ' + (/[\s+\-*/^]/.test(r) ? '(' + r + ')' : r) + ')';
  return l + ' ' + (op === '*' ? '*' : op === '/' ? '/' : op === 'mod' ? 'mod' : op) + ' ' + r;
}

function pressOperator(nextOp) {
  if (state.hasError) return;
  state.repeatOp = null;
  state.repeatVal = null;
  if (state.pendingOp && !state.isTyping && !state.hasOp) {
    state.pendingOp = nextOp;
    render();
    return;
  }
  try {
    const a = getActiveValue();
    const oHtml = curOpHtml(a);
    const o10 = curOpPlain(a, 10);
    const o11 = curOpPlain(a, 11);
    if (state.pendingOp) {
      const br = needBrackets(state.minPrec, state.pendingOp);
      state.exprHtml = formatBinaryHtml(leftExprHtml(state.pendingOp), state.pendingOp, oHtml);
      state.expr10 = formatBinaryPlain(leftExprPlain(state.pendingOp, 10), state.pendingOp, o10);
      state.expr11 = formatBinaryPlain(leftExprPlain(state.pendingOp, 11), state.pendingOp, o11);
      state.minPrec = Math.min(br ? Infinity : state.minPrec, OP_PREC[state.pendingOp]);
      state.leftOp = calc(state.leftOp, state.pendingOp, a);
    } else {
      state.exprHtml = oHtml;
      state.expr10 = o10;
      state.expr11 = o11;
      state.minPrec = Infinity;
      state.leftOp = a;
    }
    state.shown = state.leftOp;
    state.pendingOp = nextOp;
    state.isTyping = false;
    state.hasOp = false;
    state.hasVal = false;
    state.opHtml = null;
    state.op10 = null;
    state.op11 = null;
    state.histHtml = '';
    state.hist10 = '';
    state.hist11 = '';
  } catch (e) {
    showError(e);
  }
  render();
}

function pressLeftBracket() {
  if (state.hasError) return;
  const t = state.typed;
  if (state.isTyping && t.neg && t.whole.length === 0 && !t.dot) {
    state.shown = cx(frac(-1n));
    state.isTyping = false;
    state.hasVal = true;
    pressOperator('*');
    if (state.hasError) return;
  } else if ((state.isTyping && (t.whole.length > 0 || t.dot)) || state.hasOp || state.hasVal) {
    pressOperator('*');
    if (state.hasError) return;
  }
  state.stack.push({
    leftOp: state.leftOp,
    pendingOp: state.pendingOp,
    exprHtml: state.exprHtml,
    expr10: state.expr10,
    expr11: state.expr11,
    minPrec: state.minPrec,
  });
  clearExprState();
  state.typed = emptyTyped();
  state.isTyping = true;
  render();
}

function closeBracket() {
  const f = state.stack[state.stack.length - 1];
  try {
    const a = getActiveValue();
    const val = state.pendingOp ? calc(state.leftOp, state.pendingOp, a) : a;
    const html = state.pendingOp ? formatBinaryHtml(leftExprHtml(state.pendingOp), state.pendingOp, curOpHtml(a)) : curOpHtml(a);
    const p10 = state.pendingOp ? formatBinaryPlain(leftExprPlain(state.pendingOp, 10), state.pendingOp, curOpPlain(a, 10)) : curOpPlain(a, 10);
    const p11 = state.pendingOp ? formatBinaryPlain(leftExprPlain(state.pendingOp, 11), state.pendingOp, curOpPlain(a, 11)) : curOpPlain(a, 11);
    state.stack.pop();
    state.leftOp = f.leftOp;
    state.pendingOp = f.pendingOp;
    state.exprHtml = f.exprHtml;
    state.expr10 = f.expr10;
    state.expr11 = f.expr11;
    state.minPrec = f.minPrec;
    state.shown = val;
    state.isTyping = false;
    state.hasOp = true;
    state.hasVal = true;
    state.opHtml = '(' + html + ')';
    state.op10 = '(' + p10 + ')';
    state.op11 = '(' + p11 + ')';
    state.histHtml = '';
    state.hist10 = '';
    state.hist11 = '';
  } catch (e) {
    showError(e);
  }
}

function pressRightBracket() {
  if (!state.hasError && state.stack.length > 0) {
    closeBracket();
    render();
  }
}

const openBracketsHtml = () => state.stack
  .map((f) => (!f.pendingOp ? '(' : (needBrackets(f.minPrec, f.pendingOp) ? '(' + f.exprHtml + ')' : f.exprHtml) + ' ' + OP_SYM[f.pendingOp] + ' ('))
  .join(' ');

function pendingExprHtml() {
  const open = openBracketsHtml();
  const cur = state.pendingOp && state.leftOp !== null ? leftExprHtml(state.pendingOp) + ' ' + OP_SYM[state.pendingOp] : '';
  return open + (open && cur ? ' ' : '') + cur;
}

function enterConst(val, html, p10 = null, p11 = null) {
  if (state.hasError) return;
  state.repeatOp = null;
  state.repeatVal = null;
  state.shown = val;
  state.isTyping = false;
  state.hasOp = state.pendingOp !== null;
  state.hasVal = true;
  state.opHtml = html;
  state.op10 = p10;
  state.op11 = p11;
  state.histHtml = '';
  state.hist10 = '';
  state.hist11 = '';
  render();
}

const pressPi = () => enterConst(PI, 'π', 'pi', 'pi');
const pressMR = () => enterConst(state.memory, 'M', formatPlainExprVal(state.memory, 10), formatPlainExprVal(state.memory, 11));

const FACTOR_MSG = {
  'Real only': 'разложение только для вещественных чисел',
  'Factor approx': 'число приближённое, разложить нельзя',
  'Factor zero': 'у нуля нет разложения',
  'Factor big': 'число слишком велико для разложения',
};

function pressFactor() {
  if (state.hasError) return;
  const z = getActiveValue();
  const pend = pendingExprHtml();
  let out;
  let f10 = '';
  let f11 = '';
  try {
    const f = factorizeValue(z);
    out = formatBase11(z) + ' = ' + formatFactorsHtml(f);
    f10 = formatFactorsPlain(f, 10);
    f11 = formatFactorsPlain(f, 11);
  } catch (e) {
    out = esc(FACTOR_MSG[e.message] || 'разложить нельзя');
  }
  if (state.isTyping) {
    state.shown = z;
    state.isTyping = false;
    state.hasVal = true;
    if (state.pendingOp !== null) state.hasOp = true;
  }
  state.histHtml = pend ? pend + ' · ' + out : out;
  state.hist10 = f10;
  state.hist11 = f11;
  render();
}

function changeMemory(fn) {
  if (state.hasError) return;
  try {
    const a = getActiveValue();
    state.memory = fn(state.memory, a);
    state.shown = a;
    state.isTyping = false;
    state.hasOp = state.pendingOp !== null;
    state.hasVal = true;
    state.opHtml = null;
    state.op10 = null;
    state.op11 = null;
  } catch (e) {
    showError(e);
  }
  render();
}

function pressStatAdd() {
  if (state.hasError) return;
  try {
    const a = getActiveValue();
    state.statData.push(a);
    state.shown = a;
    state.isTyping = false;
    state.hasOp = state.pendingOp !== null;
    state.hasVal = true;
    state.opHtml = null;
    state.op10 = null;
    state.op11 = null;
    if (state.pendingOp === null && state.stack.length === 0) {
      state.histHtml = 'Σ' + renderB11Int(BigInt(state.statData.length)) + ' ← ' + formatBase11(a);
      state.hist10 = '';
      state.hist11 = '';
    }
  } catch (e) {
    showError(e);
  }
  render();
}

function pressStatClear() {
  state.statData = [];
  if (state.histHtml.startsWith('Σ')) {
    state.histHtml = '';
    state.hist10 = '';
    state.hist11 = '';
  }
  render();
}

const pressStat = (fn, html) => {
  if (!state.hasError) {
    try {
      const v = fn();
      enterConst(v, html, formatPlainExprVal(v, 10), formatPlainExprVal(v, 11));
    } catch (e) {
      showError(e);
      render();
    }
  }
};

const cycleAngleMode = () => {
  state.angleMode = (state.angleMode + 1) % ANGLE_MODES.length;
  try { localStorage.setItem('k11_angle_v2', String(state.angleMode)); } catch {}
  render();
};

function pressEquals() {
  if (state.hasError) return;
  while (state.stack.length > 0) {
    closeBracket();
    if (state.hasError) {
      render();
      return;
    }
  }
  try {
    if (state.pendingOp) {
      const r = getActiveValue();
      const res = calc(state.leftOp, state.pendingOp, r);
      const op = state.pendingOp;
      const hist = formatBinaryHtml(leftExprHtml(op), op, curOpHtml(r)) + ' =';
      const h10 = formatBinaryPlain(leftExprPlain(op, 10), op, curOpPlain(r, 10));
      const h11 = formatBinaryPlain(leftExprPlain(op, 11), op, curOpPlain(r, 11));
      clearExprState();
      state.histHtml = hist;
      state.hist10 = h10;
      state.hist11 = h11;
      state.repeatOp = op;
      state.repeatVal = r;
      state.shown = res;
      state.isTyping = false;
    } else if (state.repeatOp !== null && !state.isTyping) {
      const res = calc(state.shown, state.repeatOp, state.repeatVal);
      state.histHtml = formatBinaryHtml(curOpHtml(state.shown), state.repeatOp, curOpHtml(state.repeatVal)) + ' =';
      state.hist10 = formatBinaryPlain(curOpPlain(state.shown, 10), state.repeatOp, curOpPlain(state.repeatVal, 10));
      state.hist11 = formatBinaryPlain(curOpPlain(state.shown, 11), state.repeatOp, curOpPlain(state.repeatVal, 11));
      state.shown = res;
    } else if (state.opHtml) {
      state.histHtml = state.opHtml + ' =';
      state.hist10 = state.op10 || formatPlainExprVal(state.shown, 10);
      state.hist11 = state.op11 || formatPlainExprVal(state.shown, 11);
    } else {
      return;
    }
  } catch (e) {
    state.repeatOp = null;
    state.repeatVal = null;
    showError(e);
  }
  if (!state.hasError) state.lastAns = state.shown;
  state.hasOp = false;
  state.hasVal = false;
  state.opHtml = null;
  state.op10 = null;
  state.op11 = null;
  render();
}

function showError(e) {
  state.errMsg = (e && ERR_TEXT[e.message]) || 'ошибка';
  state.hasError = true;
  state.stack = [];
  clearExprState();
  state.isTyping = false;
}

function cycleDecimalMode() {
  state.decMode = (state.decMode + 1) % 3;
  try { localStorage.setItem('k11_dec', String(state.decMode)); } catch {}
  render();
}

/* === 4. ЭКРАН === */
const screenBox = document.getElementById('display');
const displayTop = document.getElementById('display-top');
const expressionLine = document.getElementById('expression');
const resultLine = document.getElementById('main-display');
const decimalLine = document.getElementById('decimal-hint');
const keypadBlock = document.getElementById('keypad');
const cornerIndicator = document.getElementById('status');
const memBadge = document.getElementById('mem-badge');
const statBadge = document.getElementById('stat-badge');

function fitWidth(el, maxPx, minPx) {
  let fs = maxPx;
  el.style.fontSize = fs + 'px';
  if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth) {
    fs = Math.max(minPx, Math.floor(fs * (el.clientWidth / el.scrollWidth) * 0.96));
    el.style.fontSize = fs + 'px';
    while (fs > minPx && el.scrollWidth > el.clientWidth) {
      fs -= 2;
      el.style.fontSize = fs + 'px';
    }
  }
}

function renderExpressionLine() {
  if (state.hasError) expressionLine.innerHTML = '';
  else if (state.histHtml) expressionLine.innerHTML = state.histHtml;
  else expressionLine.innerHTML = pendingExprHtml();
  const maxPx = screenBox.clientHeight < 135 ? 16 : 20;
  expressionLine.classList.remove('is-wrapped');
  expressionLine.style.maxHeight = '';
  fitWidth(expressionLine, maxPx, 13);
  if (expressionLine.scrollWidth > expressionLine.clientWidth) {
    expressionLine.classList.add('is-wrapped');
    expressionLine.style.maxHeight = (parseFloat(getComputedStyle(expressionLine).fontSize) * 1.3 * 3 + 4) + 'px';
    expressionLine.scrollTop = expressionLine.scrollHeight;
  }
  expressionLine.scrollLeft = 0;
}

function fitMainNumber(maxFont, availH) {
  const box = resultLine;
  const absMin = Math.min(26, maxFont);
  const comfMin = Math.min(34, maxFont);
  box.classList.remove('is-wrapped');
  box.style.maxHeight = '';
  fitWidth(box, maxFont, comfMin);
  if (box.scrollWidth <= box.clientWidth) {
    box.scrollLeft = 0;
    return;
  }
  box.classList.add('is-wrapped');
  box.style.maxHeight = availH + 'px';
  let fs = comfMin;
  box.style.fontSize = fs + 'px';
  while (fs > absMin && box.scrollHeight > box.clientHeight + 1) {
    fs -= 2;
    box.style.fontSize = Math.max(absMin, fs) + 'px';
  }
  box.scrollLeft = 0;
  box.scrollTop = state.isTyping ? box.scrollHeight : 0;
}

function renderBadges() {
  cornerIndicator.innerHTML = ANGLE_MODES[state.angleMode].label();
  memBadge.hidden = state.memory.re.num === 0n && state.memory.im.num === 0n;
  const n = state.statData.length;
  statBadge.hidden = n === 0;
  statBadge.innerHTML = n ? '· Σ' + renderB11Int(BigInt(n)) : '';
}

function renderDecimalLine() {
  decimalLine.classList.toggle('is-full', !state.hasError && state.decMode === 1);
  decimalLine.classList.toggle('is-muted', !state.hasError && state.decMode === 2);
  if (state.hasError) decimalLine.textContent = state.errMsg || 'ошибка';
  else if (state.decMode === 2) decimalLine.textContent = '10-ичная скрыта';
  else decimalLine.innerHTML = formatDecimal(getActiveValue(), state.decMode === 1);
}

function renderMainLine() {
  resultLine.innerHTML = state.hasError ? '∅' : state.isTyping ? renderTypedHtml() : formatBase11(state.shown);
}

function fitMainLine() {
  const st = getComputedStyle(screenBox);
  const padV = (parseFloat(st.paddingTop) || 0) + (parseFloat(st.paddingBottom) || 0);
  const availH = Math.max(36, screenBox.clientHeight - padV - displayTop.offsetHeight - expressionLine.offsetHeight - decimalLine.offsetHeight - 8);
  fitMainNumber(Math.min(72, Math.max(26, Math.floor(availH / 1.32))), availH);
}

function render() {
  renderBadges();
  renderDecimalLine();
  renderExpressionLine();
  renderMainLine();
  fitMainLine();
}

/* === 5. КЛАВИАТУРА === */
const un = (fn) => () => applyUnary(fn);
const op = (s) => () => pressOperator(s);

const KEYPAD_LAYOUT = [
  { area: 'clear', label: 'C', cls: 'key-clear', action: pressClear },
  { area: 'lpar', label: '(', action: pressLeftBracket },
  { area: 'rpar', label: ')', action: pressRightBracket },
  { area: 'backspace', label: '⌫', action: pressBackspace },
  { area: 'shift', label: '2nd', cls: 'key-op key-shift', action: () => { state.isSecondOn = !state.isSecondOn; } },
  { area: 'negate', label: '±', second: 'z̄', engSecond: true, action: pressNegate, secondAction: un(cConj) },
  { area: 'floor', label: '⌊x⌋', second: '{x}', action: un(floorCx), secondAction: un(fracPartCx) },
  { area: 'div', label: '÷', second: 'mod', action: op('/'), secondAction: op('mod') },
  { area: 'd8', digit: 8 },
  { area: 'd9', digit: 9 },
  { area: 'd10', digit: 10 },
  { area: 'mul', label: '×', action: op('*') },
  { area: 'd5', digit: 5 },
  { area: 'd6', digit: 6 },
  { area: 'd7', digit: 7 },
  { area: 'sub', label: '−', action: op('-') },
  { area: 'd2', digit: 2 },
  { area: 'd3', digit: 3 },
  { area: 'd4', digit: 4 },
  { area: 'add', label: '+', action: op('+') },
  { area: 'dot', label: '.', cls: '', action: pressDecimalPoint },
  { area: 'd0', digit: 0 },
  { area: 'd1', digit: 1 },
  { area: 'eq', label: '=', cls: 'key-equals', action: pressEquals },

  { area: 're', eng: 1, label: 'Re', second: 'Im', action: un(cRe), secondAction: un(cIm) },
  { area: 'mr', eng: 1, label: 'MR', second: 'MC', action: pressMR, secondAction: () => { state.memory = CZERO; render(); } },
  { area: 'mplus', eng: 1, label: 'M+', second: 'M−', action: () => changeMemory(cAdd), secondAction: () => changeMemory(cSub) },
  { area: 'pi', eng: 1, label: 'π', second: 'i', action: pressPi, secondAction: pressImaginary },
  { area: 'sin', eng: 1, label: 'sin', second: 'sin⁻¹', action: un(sine), secondAction: un(arcSine) },
  { area: 'cos', eng: 1, label: 'cos', second: 'cos⁻¹', action: un(cosine), secondAction: un(arcCosine) },
  { area: 'tan', eng: 1, label: 'tan', second: 'tan⁻¹', action: un(tangent), secondAction: un(arcTangent) },
  { area: 'modz', eng: 1, label: '|z|', second: 'arg', action: un(cModulus), secondAction: un(cArg) },
  { area: 'ln', eng: 1, label: 'ln', second: 'eˣ', action: un(naturalLog), secondAction: un(exponent) },
  { area: 'log', eng: 1, labelHtml: 'log<sub>y</sub>x', secondHtml: 'p<sup>k</sup>', action: op('log'), secondAction: pressFactor },
  { area: 'square', eng: 1, label: 'x²', second: 'xʸ', action: un((z) => cMul(z, z)), secondAction: op('^') },
  { area: 'sqrt', eng: 1, label: '√', secondHtml: '<sup>y</sup>√x', action: un(cSqrt), secondAction: op('r') },
  { area: 'stat', eng: 1, label: 'Σ+', second: 'CΣ', action: pressStatAdd, secondAction: pressStatClear },
  { area: 'mean', eng: 1, label: 'x̄', second: 'med', action: () => pressStat(() => statMean(state.statData), 'x̄'), secondAction: () => pressStat(() => statMedian(state.statData), 'med') },
  { area: 'std', eng: 1, label: 'σ', second: 's', action: () => pressStat(() => statDev(state.statData, false), 'σ'), secondAction: () => pressStat(() => statDev(state.statData, true), 's') },
  { area: 'inv', eng: 1, label: '1/x', second: 'n!', action: un((z) => cDiv(CONE, z)), secondAction: un(cFactorial) },
];

const keyButtons = [];
const ENG_QUERY = window.matchMedia('(orientation:landscape) and (min-width:640px)');
const secondAvailable = (cfg) => Boolean((cfg.second || cfg.secondHtml) && !(cfg.engSecond && !ENG_QUERY.matches));

function pressKey(cfg) {
  if (state.isSecondOn && cfg.secondAction && secondAvailable(cfg)) cfg.secondAction();
  else cfg.action();
  updateSecondLabels();
}

function bindKeyPress(btn, fn) {
  btn.addEventListener('pointerdown', () => {
    btn.classList.add('is-down');
    btn.blur();
    fn();
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    btn.addEventListener(ev, () => btn.classList.remove('is-down'));
  }
  btn.addEventListener('click', (e) => {
    if (e.detail === 0) fn();
  });
}

function buildKeypad() {
  for (const cfg of KEYPAD_LAYOUT) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.area = cfg.area;
    if (cfg.digit !== undefined) {
      btn.innerHTML = svgDigit(cfg.digit);
      btn.setAttribute('aria-label', 'Цифра ' + cfg.digit);
      bindKeyPress(btn, () => pressDigit(cfg.digit));
    } else {
      btn.className = cfg.eng ? 'key-op key-eng' : (cfg.cls !== undefined ? cfg.cls : 'key-op');
      if (cfg.engSecond) btn.classList.add('eng-second');
      btn.innerHTML = '<span class="key-main"></span>' + ((cfg.second || cfg.secondHtml) ? '<span class="key-hint"></span>' : '');
      bindKeyPress(btn, () => pressKey(cfg));
    }
    keypadBlock.appendChild(btn);
    keyButtons.push({ button: btn, cfg });
  }
}

function updateSecondLabels() {
  for (const { button, cfg } of keyButtons) {
    if (cfg.digit !== undefined) continue;
    const isSec = Boolean(state.isSecondOn && secondAvailable(cfg));
    const main = button.querySelector('.key-main');
    if (isSec) {
      if (cfg.secondHtml) main.innerHTML = cfg.secondHtml;
      else main.textContent = cfg.second;
    } else if (cfg.labelHtml) {
      main.innerHTML = cfg.labelHtml;
    } else {
      main.textContent = cfg.label;
    }
    const hint = button.querySelector('.key-hint');
    if (hint) {
      if (isSec) {
        if (cfg.labelHtml) hint.innerHTML = cfg.labelHtml;
        else hint.textContent = cfg.label;
      } else {
        if (cfg.secondHtml) hint.innerHTML = cfg.secondHtml;
        else hint.textContent = cfg.second;
      }
    }
    button.classList.toggle('is-sec', isSec);
    if (cfg.area === 'shift') button.classList.toggle('is-active', state.isSecondOn);
  }
}

/* === 6. КОНСТАНТЫ, ЭКСПОРТ, БУФЕР ОБМЕНА, МОДАЛЬНЫЕ ОКНА === */
function persistConstants() {
  state.constantsUpdatedAt = Date.now();
  try {
    localStorage.setItem('k11_constants', JSON.stringify({ updatedAt: state.constantsUpdatedAt, items: state.constants }));
  } catch {}
}

function nextDefaultConstName() {
  let i = 1;
  while (state.constants.some((c) => c.name === 'K' + i)) i++;
  return 'K' + i;
}

function stripModuleSyntax(code) {
  return code
    .replace(/^['"]use strict['"];?\r?\n?/gm, '')
    .replace(new RegExp('^import\\s+[\\s\\S]*?\\s+from\\s+[\'"][^\'"]+[\'"];?\\r?\\n?', 'gm'), '')
    .replace(new RegExp('^export\\s+(?=(?:const|let|var|function|async\\s+function|class)\\b)', 'gm'), '')
    .replace(new RegExp('^export\\s*\\{[\\s\\S]*?\\};?\\r?\\n?', 'gm'), '')
    .trim();
}

async function exportSelfWithConstants() {
  const clone = document.documentElement.cloneNode(true);
  for (const id of ['keypad', 'manual-tabs', 'manual-body', 'const-body', 'sheet-body', 'status']) {
    clone.querySelector('#' + id).innerHTML = '';
  }
  clone.querySelector('#mem-badge').hidden = true;
  const sb = clone.querySelector('#stat-badge');
  sb.hidden = true;
  sb.innerHTML = '';
  const exp = clone.querySelector('#expression');
  const main = clone.querySelector('#main-display');
  const dec = clone.querySelector('#decimal-hint');
  exp.innerHTML = '';
  exp.className = 'expression';
  exp.removeAttribute('style');
  main.textContent = '0';
  main.className = 'main-display';
  main.removeAttribute('style');
  dec.textContent = '= 0';
  dec.className = 'decimal-hint';
  for (const d of clone.querySelectorAll('dialog[open]')) d.removeAttribute('open');

  const linkEl = clone.querySelector('link[rel="stylesheet"][href="style.css"]');
  const modEl = clone.querySelector('script[type="module"][src="js/app.js"]');
  if (linkEl && modEl) {
    try {
      const modFiles = ['js/math.js', 'js/format.js', 'js/parser.js', 'js/data.js', 'js/app.js'];
      const [cssText, ...jsTexts] = await Promise.all(
        ['style.css', ...modFiles].map((path) => fetch(path).then((r) => {
          if (!r.ok) throw Error(path);
          return r.text();
        }))
      );
      const styleEl = clone.ownerDocument.createElement('style');
      styleEl.textContent = '\n' + cssText.trim() + '\n';
      linkEl.replaceWith(styleEl);

      const scriptEl = clone.ownerDocument.createElement('script');
      scriptEl.textContent = "\n'use strict';\n\n" + jsTexts.map(stripModuleSyntax).join('\n\n') + '\n';
      modEl.replaceWith(scriptEl);
    } catch {}
  }

  let dataEl = clone.querySelector('#saved-constants');
  if (!dataEl) {
    dataEl = clone.ownerDocument.createElement('script');
    dataEl.type = 'application/json';
    dataEl.id = 'saved-constants';
    clone.querySelector('body').appendChild(dataEl);
  }
  dataEl.textContent = JSON.stringify({ updatedAt: state.constantsUpdatedAt, items: state.constants }).replace(/</g, '\\u003c');

  const url = URL.createObjectURL(new Blob(['<!DOCTYPE html>\n' + clone.outerHTML], { type: 'text/html;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = 'calc-11.html';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function copyText(txt, btn) {
  const label = btn.dataset.label || btn.textContent;
  btn.dataset.label = label;
  clearTimeout(btn._cpTimer);
  const done = (ok) => {
    btn.textContent = ok ? 'Скопировано' : 'Не удалось';
    btn._cpTimer = setTimeout(() => { btn.textContent = label; }, 1400);
  };
  const legacy = () => {
    const ta = document.createElement('textarea');
    ta.value = txt;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    (btn.closest('dialog') || document.body).appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, txt.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(() => done(true)).catch(() => done(legacy()));
  } else {
    done(legacy());
  }
}

/* ---- Окно констант K ---- */
const constDialog = document.getElementById('const-dialog');
const constBodyEl = document.getElementById('const-body');
const unpackConst = (c) => cx(
  frac(BigInt(c.re.num), BigInt(c.re.den), Boolean(c.re.approx)),
  frac(BigInt(c.im.num), BigInt(c.im.den), Boolean(c.im.approx))
);
const packConst = (name, note, z) => ({
  name,
  note,
  re: { num: z.re.num.toString(), den: z.re.den.toString(), approx: z.re.approx },
  im: { num: z.im.num.toString(), den: z.im.den.toString(), approx: z.im.approx },
});

const otherBaseView = (z) => (inputBase === 10
  ? 'В системе 11: ' + formatBase11(z)
  : 'В системе 10: ' + esc(formatDecimalPlain(z, false).replace(/^[=≈]\s*/, '')));

function renderConstDialog() {
  const ansHtml = state.lastAns
    ? '<div class="const-item"><button type="button" class="const-pick" data-ans="1"><div class="const-name">Ans <span class="const-note">— последний результат</span></div><div class="const-val">' + formatBase11(state.lastAns) + '</div></button></div>'
    : '';
  let libHtml = '<h3>Готовые константы</h3>';
  LIB_CONST_LIST.forEach((it, i) => {
    libHtml += '<div class="const-item"><button type="button" class="const-pick" data-lib="' + i + '"><div class="const-name">' + esc(it.name) + ' <span class="const-note">— ' + esc(it.note) + '</span></div><div class="const-val">' + formatBase11(it.val) + '</div></button></div>';
  });
  const listHtml = state.constants.length
    ? state.constants.map((c, i) => {
        const z = unpackConst(c);
        return '<div class="const-item">' +
          '<button type="button" class="const-pick" data-use="' + i + '">' +
            '<div class="const-name">' + esc(c.name) + (c.note ? ' <span class="const-note">— ' + esc(c.note) + '</span>' : '') + '</div>' +
            '<div class="const-val">' + formatBase11(z) + ' <span class="const-note">(' + esc(formatDecimalPlain(z, false).replace(/^[=≈]\s*/, '')) + ')</span></div>' +
          '</button>' +
          '<button type="button" class="act-btn danger" data-del="' + i + '" aria-label="Удалить">✕</button>' +
        '</div>';
      }).join('')
    : '<p style="color:var(--sub);margin:0 0 12px">Список пока пуст — добавьте константу ниже, чтобы брать её в расчёт одним касанием.</p>';

  constBodyEl.innerHTML =
    ansHtml + libHtml + '<h3>Мои константы</h3>' + listHtml +
    '<div class="card">' +
      '<div class="row-btns" style="justify-content:space-between;align-items:center;margin:0 0 4px">' +
        '<strong style="font-size:14px">Добавить константу</strong>' +
        '<button type="button" class="act-btn" id="c-from-screen">С экрана</button>' +
      '</div>' +
      baseToggleHtml('cb') +
      '<input class="fld" id="c-dec" type="text" placeholder="' + (inputBase === 11 ? '3.1L15A, 1/L или 3+4i' : '6.62607015e-34, 1/137 или 3+4i') + '">' +
      '<div class="preview-box" id="c-preview" style="color:var(--sub)">Здесь появится 11-ричный вид.</div>' +
      '<div class="fld-row">' +
        '<input class="fld" id="c-name" maxlength="16" placeholder="Имя (напр. ' + nextDefaultConstName() + ')">' +
        '<input class="fld" id="c-note" maxlength="80" placeholder="Описание (необязательно)">' +
      '</div>' +
      '<div id="c-err" class="err-text"></div>' +
      '<div class="row-btns" style="margin:2px 0 0"><button type="button" class="act-btn primary" id="c-save">Сохранить</button></div>' +
    '</div>' +
    '<div class="row-btns" style="margin:8px 0 0"><button type="button" class="act-btn" id="export-self">Сохранить файл с константами (calc-11.html)</button></div>';

  for (const b of constBodyEl.querySelectorAll('[data-use]')) {
    b.onclick = () => {
      const c = state.constants[Number(b.dataset.use)];
      const val = unpackConst(c);
      closeDlg(constDialog);
      if (state.hasError) state.hasError = false;
      enterConst(val, esc(c.name), formatPlainExprVal(val, 10), formatPlainExprVal(val, 11));
    };
  }
  for (const b of constBodyEl.querySelectorAll('[data-del]')) {
    b.onclick = () => {
      state.constants.splice(Number(b.dataset.del), 1);
      persistConstants();
      renderConstDialog();
    };
  }
  for (const b of constBodyEl.querySelectorAll('[data-lib]')) {
    b.onclick = () => {
      const it = LIB_CONST_LIST[Number(b.dataset.lib)];
      closeDlg(constDialog);
      if (state.hasError) state.hasError = false;
      enterConst(it.val, esc(it.name), formatPlainExprVal(it.val, 10), formatPlainExprVal(it.val, 11));
    };
  }
  const ansBtn = constBodyEl.querySelector('[data-ans]');
  if (ansBtn) {
    ansBtn.onclick = () => {
      closeDlg(constDialog);
      if (state.hasError) state.hasError = false;
      enterConst(state.lastAns, 'Ans', formatPlainExprVal(state.lastAns, 10), formatPlainExprVal(state.lastAns, 11));
    };
  }

  const cDec = document.getElementById('c-dec');
  const cPrev = document.getElementById('c-preview');
  const cErr = document.getElementById('c-err');
  let capturedVal = null;

  const updatePreview = () => {
    cErr.textContent = '';
    const raw = cDec.value.trim();
    if (!raw) {
      cPrev.style.color = 'var(--sub)';
      cPrev.textContent = inputBase === 10 ? 'Здесь появится 11-ричный вид.' : 'Здесь появится 10-ичный вид.';
      return;
    }
    try {
      const z = parsePastedExpression(raw, inputBase).value;
      cPrev.style.color = 'var(--text)';
      cPrev.innerHTML = otherBaseView(z);
    } catch (err) {
      cPrev.style.color = '#e5484d';
      cPrev.textContent = err.message;
    }
  };

  cDec.oninput = () => {
    capturedVal = null;
    updatePreview();
  };

  document.getElementById('c-from-screen').onclick = () => {
    if (state.hasError) {
      cErr.textContent = 'Сначала очистите ошибку на экране';
      return;
    }
    const z = getActiveValue();
    if (!cApprox(z)) {
      cDec.value = inputBase === 10 ? formatExactComplex10(z) : formatBase11Plain(z);
      capturedVal = null;
      updatePreview();
    } else {
      cDec.value = (inputBase === 10 ? formatDecimalPlain(z, true).replace(/^[=≈]\s*/, '') : formatBase11Plain(z)).replace(/…/g, '');
      capturedVal = z;
      cErr.textContent = '';
      cPrev.style.color = 'var(--text)';
      cPrev.innerHTML = 'С экрана (11): ' + formatBase11(z);
    }
  };

  document.getElementById('c-save').onclick = () => {
    const name = document.getElementById('c-name').value.trim() || nextDefaultConstName();
    const note = document.getElementById('c-note').value.trim();
    if (state.constants.some((c) => c.name === name)) {
      cErr.textContent = 'Имя «' + name + '» уже занято — выберите другое';
      return;
    }
    let val = capturedVal;
    if (!val) {
      try {
        val = parsePastedExpression(cDec.value, inputBase).value;
      } catch (err) {
        cErr.textContent = err.message;
        return;
      }
    }
    state.constants.push(packConst(name, note, val));
    persistConstants();
    renderConstDialog();
  };

  document.getElementById('export-self').onclick = exportSelfWithConstants;

  for (const b of [10, 11]) {
    document.getElementById('cb' + b).onclick = () => {
      const keep = ['c-name', 'c-note'].map((id) => document.getElementById(id).value);
      setInputBase(b);
      renderConstDialog();
      document.getElementById('c-name').value = keep[0];
      document.getElementById('c-note').value = keep[1];
    };
  }
}

function openConstDialog() {
  renderConstDialog();
  openDlg(constDialog);
}

/* ---- Окно работы с числом/выражением и выборкой Σ ---- */
const sheetDialog = document.getElementById('sheet-dialog');
const sheetTitle = document.getElementById('sheet-title');
const sheetSub = document.getElementById('sheet-sub');
const sheetBody = document.getElementById('sheet-body');
const COPY_ICON = '<span class="copy-ico" title="Копировать — выберите формат справа" aria-label="Копировать" role="img"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.6"/><path d="M10.5 5.5V3.9A1.4 1.4 0 0 0 9.1 2.5H3.9A1.4 1.4 0 0 0 2.5 3.9V9.1A1.4 1.4 0 0 0 3.9 10.5H5.5"/></svg></span>';

let inputBase = loadMod('k11_in_base', 2) === 1 ? 10 : 11;
const setInputBase = (b) => {
  inputBase = b;
  try { localStorage.setItem('k11_in_base', b === 10 ? '1' : '0'); } catch {}
};

const baseToggleHtml = (id) => '<div class="row-btns">' +
  '<button type="button" class="act-btn ' + (inputBase === 11 ? 'primary' : '') + '" id="' + id + '11">11-ричная (A = 10, L = 6)</button>' +
  '<button type="button" class="act-btn ' + (inputBase === 10 ? 'primary' : '') + '" id="' + id + '10">10-ичная</button>' +
  '</div>';

function activeExprPair(f10, f11) {
  if (state.hist10 && state.hist11) return { e10: state.hist10, e11: state.hist11, isHist: true };
  if (state.pendingOp && state.leftOp !== null) {
    const hasRight = (state.isTyping && (state.typed.whole.length > 0 || state.typed.dot)) || state.hasOp || state.hasVal;
    if (hasRight && state.stack.length === 0) {
      const a = getActiveValue();
      return {
        e10: formatBinaryPlain(leftExprPlain(state.pendingOp, 10), state.pendingOp, curOpPlain(a, 10)),
        e11: formatBinaryPlain(leftExprPlain(state.pendingOp, 11), state.pendingOp, curOpPlain(a, 11)),
        isHist: false,
      };
    }
  }
  if (f10 && f11) return { e10: f10, e11: f11, isHist: false };
  return null;
}

function openSheet(mode, focusPaste = false) {
  if (mode === 'io') {
    sheetTitle.textContent = 'Число и выражение на экране';
    sheetSub.textContent = 'Копирование и точная вставка (10 / 11, a+bi, A = 10, L = 6)';
    const cur = getActiveValue();
    let p11 = '';
    let p10Preview = '';
    let p10Copy = '';
    let fHtml = '';
    let f10 = '';
    let f11 = '';
    let exprPair = null;
    let fracStr = '';
    if (!state.hasError) {
      p11 = formatBase11Plain(cur);
      p10Preview = formatDecimalPlain(cur, true).replace(/^[=≈]\s*/, '');
      p10Copy = p10Preview.replace(/…/g, '');
      try {
        const f = factorizeValue(cur);
        fHtml = formatFactorsHtml(f);
        f10 = formatFactorsPlain(f, 10);
        f11 = formatFactorsPlain(f, 11);
      } catch {}
      exprPair = activeExprPair(f10, f11);
      if (isReal(cur) && !cur.re.approx && cur.re.den > 1n) fracStr = cur.re.num + '/' + cur.re.den;
    }
    const fracLabel = fracStr.length > 16 ? 'Дробь' : 'Дробь ' + fracStr;
    const exprLineHtml = (!state.hasError && exprPair && exprPair.e10 !== f10)
      ? '<p style="font-size:12px;color:var(--sub);word-break:break-all">Выражение: ' + esc(exprPair.e11) + '</p>'
      : '';
    const cardBody = state.hasError
      ? '<p style="color:#e5484d">На экране ошибка — вставьте число или выражение ниже.</p>'
      : '<p>' + formatBase11(cur) + '</p><p style="font-size:12px;color:var(--sub);word-break:break-all">' + esc(p10Preview) + '</p>' + exprLineHtml + (fHtml ? '<p>= ' + fHtml + '</p>' : '');

    sheetBody.innerHTML =
      '<div class="card">' + cardBody +
      '<div class="row-btns copy-row" style="margin-bottom:0">' +
        COPY_ICON +
        '<button type="button" class="act-btn" id="cp11"' + (state.hasError ? ' disabled' : '') + '>Число в 11</button>' +
        '<button type="button" class="act-btn" id="cp10"' + (state.hasError ? ' disabled' : '') + '>Число в 10</button>' +
        '<button type="button" class="act-btn" id="cpe11"' + (!exprPair ? ' disabled' : '') + '>Выражение в 11</button>' +
        '<button type="button" class="act-btn" id="cpe10"' + (!exprPair ? ' disabled' : '') + '>Выражение в 10</button>' +
        (fracStr ? '<button type="button" class="act-btn" id="cpfr" title="' + esc(fracStr) + '">' + esc(fracLabel) + '</button>' : '') +
      '</div></div>' +
      '<h3>Вставить число или выражение</h3>' +
      baseToggleHtml('pb') +
      '<input class="fld" id="paste-in" type="text" placeholder="' + (inputBase === 10 ? 'Напр.: 6.626e-34, 1/137, 3+4i или 2^2*3^2' : 'Напр.: 3.1L15A, 3+4i или 2^2*3*L') + '">' +
      '<div id="paste-err" class="err-text"></div>' +
      '<div class="row-btns"><button type="button" class="act-btn" id="paste-clip">Из буфера</button><button type="button" class="act-btn primary" id="paste-apply">На экран</button></div>';

    document.getElementById('cp10').onclick = (e) => copyText(p10Copy, e.target);
    document.getElementById('cp11').onclick = (e) => copyText(p11, e.target);
    if (exprPair) {
      document.getElementById('cpe10').onclick = (e) => copyText(exprPair.e10, e.target);
      document.getElementById('cpe11').onclick = (e) => copyText(exprPair.e11, e.target);
    }
    const cpfr = document.getElementById('cpfr');
    if (cpfr) cpfr.onclick = (e) => copyText(fracStr, e.target);

    const pin = document.getElementById('paste-in');
    const perr = document.getElementById('paste-err');
    document.getElementById('pb10').onclick = () => {
      const v = pin.value;
      setInputBase(10);
      openSheet('io', true);
      document.getElementById('paste-in').value = v;
    };
    document.getElementById('pb11').onclick = () => {
      const v = pin.value;
      setInputBase(11);
      openSheet('io', true);
      document.getElementById('paste-in').value = v;
    };
    document.getElementById('paste-clip').onclick = async () => {
      try {
        if (navigator.clipboard && navigator.clipboard.readText) pin.value = await navigator.clipboard.readText();
        else pin.focus();
      } catch {
        pin.focus();
        perr.textContent = 'Сделайте долгое нажатие в поле → Вставить';
      }
    };
    const applyPaste = () => {
      try {
        const res = parsePastedExpression(pin.value, inputBase);
        closeDlg(sheetDialog);
        if (state.hasError) state.hasError = false;
        if (res.isLiteral) {
          enterConst(res.value, res.isPi ? 'π' : null, res.isPi ? 'pi' : null, res.isPi ? 'pi' : null);
        } else {
          clearExprState();
          state.stack = [];
          state.shown = res.value;
          state.lastAns = res.value;
          state.isTyping = false;
          state.histHtml = res.html + ' =';
          state.hist10 = res.p10;
          state.hist11 = res.p11;
          render();
        }
      } catch (err) {
        perr.textContent = err.message;
      }
    };
    document.getElementById('paste-apply').onclick = applyPaste;
    pin.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyPaste();
      }
    };
    openDlg(sheetDialog);
    if (focusPaste) pin.focus();
    return;
  }

  sheetTitle.textContent = 'Выборка статистики (Σ)';
  sheetSub.textContent = 'Список чисел, показатели и удаление опечаток';
  const d = state.statData;
  const allReal = d.every(isReal);
  const summary = d.length
    ? '<div class="card"><p><strong>Чисел:</strong> ' + d.length + ' · <strong>x̄</strong> = ' + formatBase11(statMean(d)) +
      (allReal ? ' · <strong>med</strong> = ' + formatBase11(statMedian(d)) + '</p><p><strong>σ</strong> = ' + formatBase11(statDev(d, false)) + (d.length >= 2 ? ' · <strong>s</strong> = ' + formatBase11(statDev(d, true)) : '') : '</p><p style="color:var(--sub);font-size:12px">med, σ, s доступны для вещественной выборки') + '</p></div>'
    : '<div class="card"><p>Список пуст.</p></div>';
  const items = d.map((z, i) =>
    '<div class="const-item"><div class="const-meta"><div class="const-val">#' + (i + 1) + ': ' + formatBase11(z) +
    ' <span class="const-note">(' + esc(formatDecimalPlain(z, false)) + ')</span></div></div>' +
    '<button type="button" class="act-btn danger" data-sdel="' + i + '">✕</button></div>'
  ).join('');
  sheetBody.innerHTML = summary + items + (d.length ? '<div class="row-btns"><button type="button" class="act-btn danger" id="s-clear">Очистить всё (CΣ)</button></div>' : '');
  for (const b of sheetBody.querySelectorAll('[data-sdel]')) {
    b.onclick = () => {
      state.statData.splice(Number(b.dataset.sdel), 1);
      render();
      openSheet('stat');
    };
  }
  const sc = document.getElementById('s-clear');
  if (sc) {
    sc.onclick = () => {
      pressStatClear();
      closeDlg(sheetDialog);
    };
  }
  openDlg(sheetDialog);
}

/* ---- Встроенный учебник ---- */
const manualDialog = document.getElementById('manual-dialog');
const manualTabsEl = document.getElementById('manual-tabs');
const manualBodyEl = document.getElementById('manual-body');
let activeTabId = MANUAL_TABS[0].id;

function selectTab(id) {
  activeTabId = id;
  for (const b of manualTabsEl.children) b.setAttribute('aria-selected', String(b.dataset.tabId === id));
  manualBodyEl.innerHTML = (MANUAL_TABS.find((t) => t.id === id) || MANUAL_TABS[0]).render();
  manualBodyEl.scrollTop = 0;
}

function buildManual() {
  for (const tab of MANUAL_TABS) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dlg-tab';
    b.role = 'tab';
    b.dataset.tabId = tab.id;
    b.textContent = tab.title;
    b.onclick = () => selectTab(tab.id);
    manualTabsEl.appendChild(b);
  }
  selectTab(activeTabId);
}

/* === 7. ДИАЛОГИ, ГОРЯЧИЕ КЛАВИШИ И СТАРТ === */
const openDlg = (d) => {
  if (!d.open) (d.showModal ? d.showModal() : d.setAttribute('open', ''));
};
const closeDlg = (d) => {
  if (d.open) (d.close ? d.close() : d.removeAttribute('open'));
};

const KEY_ACTIONS = {
  '.': pressDecimalPoint,
  ',': pressDecimalPoint,
  a: () => pressDigit(10),
  A: () => pressDigit(10),
  l: () => pressDigit(6),
  L: () => pressDigit(6),
  Backspace: pressBackspace,
  Escape: pressClear,
  Delete: pressClear,
  '!': un(cFactorial),
  _: pressNegate,
  '(': pressLeftBracket,
  ')': pressRightBracket,
  p: pressPi,
  P: pressPi,
  i: pressImaginary,
  I: pressImaginary,
  Enter: pressEquals,
  '=': pressEquals,
  '+': op('+'),
  '-': op('-'),
  '*': op('*'),
  '/': op('/'),
  '^': op('^'),
};

function handleKeydown(e) {
  const anyOpen = manualDialog.open || constDialog.open || sheetDialog.open;
  if ((e.ctrlKey || e.metaKey) && (e.key === 'v' || e.key === 'V') && !anyOpen) {
    e.preventDefault();
    openSheet('io', true);
    return;
  }
  if (e.key === 'F1' || (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey)) {
    e.preventDefault();
    if (manualDialog.open) {
      closeDlg(manualDialog);
    } else {
      closeDlg(constDialog);
      closeDlg(sheetDialog);
      openDlg(manualDialog);
    }
    return;
  }
  if ((e.key === 'k' || e.key === 'K') && !e.ctrlKey && !e.metaKey && !e.altKey && !anyOpen) {
    e.preventDefault();
    openConstDialog();
    return;
  }
  if (anyOpen || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key >= '0' && e.key <= '9') {
    pressDigit(Number(e.key));
    return;
  }
  const act = KEY_ACTIONS[e.key];
  if (!act) return;
  if (e.key === '/' || e.key === 'Enter' || e.key === '=' || e.key === 'Backspace') e.preventDefault();
  act();
}

decimalLine.addEventListener('click', cycleDecimalMode);
cornerIndicator.addEventListener('click', cycleAngleMode);
statBadge.addEventListener('click', () => openSheet('stat'));
resultLine.addEventListener('click', () => openSheet('io', false));
document.getElementById('const-btn').addEventListener('click', openConstDialog);
document.getElementById('help-btn').addEventListener('click', () => openDlg(manualDialog));
document.getElementById('const-close').addEventListener('click', () => closeDlg(constDialog));
document.getElementById('sheet-close').addEventListener('click', () => closeDlg(sheetDialog));
document.getElementById('manual-close').addEventListener('click', () => closeDlg(manualDialog));
for (const dlg of [constDialog, sheetDialog, manualDialog]) {
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) closeDlg(dlg);
  });
}

window.addEventListener('resize', render);
ENG_QUERY.addEventListener('change', updateSecondLabels);
if (window.visualViewport) window.visualViewport.addEventListener('resize', render);
window.addEventListener('keydown', handleKeydown);

buildKeypad();
buildManual();
updateSecondLabels();
render();