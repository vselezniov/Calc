import { frac, neg, cx, CI, PI, cNeg, cSqrt, cFactorial, cPower, logBase, calc } from './math.js';
import { MINUS_GLYPH, formatBase11, formatPlainExprReal } from './format.js';

export const ERR_TEXT = {
  'Real only': 'только для вещественных чисел',
  'Div0': 'деление на ноль',
  'Tan': 'tan не определён',
  'Arg 0': 'у нуля нет угла',
  'Complex exp': 'для комплексных чисел не поддерживается',
  'Complex power': 'для комплексных чисел не поддерживается',
  'Root<0': 'вне области определения',
  '(-1)^even': 'вне области определения',
  'Pow': 'вне области определения',
  'Deg': 'слишком большая степень корня',
  'Log': 'вне области определения',
  'Domain': 'вне области определения',
  'Fact': 'n! только для целых от 0',
  'Overflow': 'слишком большое число',
  'Inf': 'слишком большое число',
  'Range': 'слишком большое число',
  '0^neg': 'ноль в отрицательной степени',
  'Stat': 'в выборке нет данных',
};

const SUP_MAP = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁻': '-', '⁺': '+', 'ᵃ': 'A', 'ᴬ': 'A', 'ˡ': 'L', 'ᴸ': 'L',
};
const SUB_MAP = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
};

const digitVal = (c, baseNum) => {
  if (c >= '0' && c <= '9') return c.charCodeAt(0) - 48;
  if (baseNum === 11 && (c === 'a' || c === 'A')) return 10;
  if (baseNum === 11 && (c === 'l' || c === 'L')) return 6;
  return -1;
};

function parseDigits(txt, baseNum) {
  const b = BigInt(baseNum);
  let v = 0n;
  for (const c of txt) {
    const d = digitVal(c, baseNum);
    if (d < 0 || d >= baseNum) throw Error('Знак «' + c + '» не подходит');
    v = v * b + BigInt(d);
  }
  return v;
}

function parseSimpleReal(str, baseNum) {
  let s = str.trim().replace(/[\s_]+/g, '').replace(/,/g, '.').replace(/[−–]/g, '-');
  if (!s) throw Error('Введите число');
  let sign = 1n;
  if (s[0] === '-' || s[0] === '+') {
    if (s[0] === '-') sign = -1n;
    s = s.slice(1);
  }
  let exp10 = 0;
  if (baseNum === 10) {
    const parts = s.split(/[eE]/);
    if (parts.length > 2) throw Error('Лишняя буква e');
    s = parts[0];
    if (parts.length === 2) {
      if (!/^[+-]?\d+$/.test(parts[1])) throw Error('Неверный порядок e');
      exp10 = Number(parts[1]);
      if (Math.abs(exp10) > 3000) throw Error('Порядок велик');
    }
  }
  const dotParts = s.split('.');
  if (dotParts.length > 2) throw Error('Лишняя точка');
  const wStr = dotParts[0] || '';
  const fStr = dotParts[1] || '';
  if (wStr.length + fStr.length === 0 || wStr.length + fStr.length > 1500) throw Error('Проверьте число');
  const b = BigInt(baseNum);
  let num = parseDigits(wStr, baseNum) * (b ** BigInt(fStr.length)) + parseDigits(fStr, baseNum);
  let den = b ** BigInt(fStr.length);
  if (exp10 > 0) num *= 10n ** BigInt(exp10);
  else if (exp10 < 0) den *= 10n ** BigInt(-exp10);
  return frac(sign * num, den, false);
}

function tokenizeExpr(raw, baseNum) {
  const dCls = baseNum === 11 ? '[0-9aAlL]' : '[0-9]';
  const s = raw.trim().replace(/\s*=\s*$/, '').replace(/[−–]/g, '-')
    .replace(new RegExp('(' + dCls + '),(' + dCls + ')', 'g'), '$1.$2')
    .replace(new RegExp('(^|[^0-9A-Za-z.]),(' + dCls + ')', 'g'), '$1.$2');
  if (!s) throw Error('Введите число или выражение');
  const tokens = [];
  let i = 0;
  let prevEnd = 0;
  const isWordChar = (c) => /[a-zA-Z0-9]/.test(c || '');

  while (i < s.length) {
    if (/\s/.test(s[i])) {
      i++;
      continue;
    }
    const spacedBefore = i > prevEnd;
    if (s.slice(i, i + 3).toLowerCase() === 'log' && (s[i + 3] === '_' || SUB_MAP[s[i + 3]] !== undefined)) {
      tokens.push({ type: 'log', spacedBefore });
      i += 3;
      if (s[i] === '_') {
        i++;
      } else {
        let sub = '';
        while (i < s.length && SUB_MAP[s[i]] !== undefined) sub += SUB_MAP[s[i++]];
        tokens.push({
          type: 'num',
          val: parseSimpleReal(sub, baseNum),
          origBase: baseNum,
          origRaw: baseNum === 11 ? sub.replace(/6/g, 'L') : sub,
          spacedBefore: false,
        });
      }
      prevEnd = i;
      continue;
    }
    if (s.slice(i, i + 3).toLowerCase() === 'mod' && !isWordChar(s[i + 3])) {
      tokens.push({ type: 'op', op: 'mod', spacedBefore });
      i += 3;
      prevEnd = i;
      continue;
    }
    if (s[i] === 'π') {
      tokens.push({ type: 'pi', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (s.slice(i, i + 2).toLowerCase() === 'pi' && !isWordChar(s[i + 2])) {
      tokens.push({ type: 'pi', spacedBefore });
      i += 2;
      prevEnd = i;
      continue;
    }
    if (s[i] === '√') {
      tokens.push({ type: 'sqrt', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (s.slice(i, i + 4).toLowerCase() === 'sqrt' && !isWordChar(s[i + 4])) {
      tokens.push({ type: 'sqrt', spacedBefore });
      i += 4;
      prevEnd = i;
      continue;
    }
    if ((s[i] === 'i' || s[i] === 'I') && !/[a-zA-Z]/.test(s[i + 1] || '')) {
      tokens.push({ type: 'imag', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (SUP_MAP[s[i]] !== undefined) {
      let rawSup = '';
      while (i < s.length && SUP_MAP[s[i]] !== undefined) rawSup += SUP_MAP[s[i++]];
      if (!/^[+-]?[0-9aAlL]+$/.test(rawSup)) throw Error('Неверная степень');
      if (baseNum === 10 && /[aAlL]/.test(rawSup)) throw Error('В 10-ичной системе буквы A/L недопустимы');
      const normSup = baseNum === 11 ? rawSup.replace(/a/g, 'A').replace(/[l6]/g, 'L') : rawSup;
      tokens.push({ type: 'sup', val: parseSimpleReal(normSup, baseNum), origRaw: normSup, spacedBefore });
      prevEnd = i;
      continue;
    }
    const start = i;
    const isDigitHere = digitVal(s[i], baseNum) >= 0;
    if (isDigitHere || (s[i] === '.' && digitVal(s[i + 1] || '', baseNum) >= 0)) {
      let wStr = '';
      let fStr = '';
      let repStr = '';
      let expStr = '';
      while (i < s.length && (digitVal(s[i], baseNum) >= 0 || s[i] === '_')) {
        if (s[i] !== '_') wStr += s[i];
        i++;
      }
      if (s[i] === '.') {
        i++;
        while (i < s.length && (digitVal(s[i], baseNum) >= 0 || s[i] === '_')) {
          if (s[i] !== '_') fStr += s[i];
          i++;
        }
        if (s[i] === '(') {
          let j = i + 1;
          let cand = '';
          while (j < s.length && (digitVal(s[j], baseNum) >= 0 || s[j] === '_')) {
            if (s[j] !== '_') cand += s[j];
            j++;
          }
          if (cand.length > 0 && s[j] === ')') {
            repStr = cand;
            i = j + 1;
          }
        }
      }
      if (!repStr && baseNum === 10 && (s[i] === 'e' || s[i] === 'E')) {
        expStr += s[i++];
        if (s[i] === '+' || s[i] === '-') expStr += s[i++];
        let eDig = '';
        while (i < s.length && s[i] >= '0' && s[i] <= '9') eDig += s[i++];
        if (!eDig) throw Error('Неверный порядок e');
        expStr += eDig;
      }
      if (s[i] === '…') i++;
      if (wStr.length + fStr.length + repStr.length === 0 || wStr.length + fStr.length + repStr.length > 1500) {
        throw Error('Проверьте число');
      }
      let val;
      if (repStr) {
        const b = BigInt(baseNum);
        const bk = b ** BigInt(fStr.length);
        const bm1 = (b ** BigInt(repStr.length)) - 1n;
        val = frac(
          parseDigits(wStr, baseNum) * bk * bm1 + parseDigits(fStr, baseNum) * bm1 + parseDigits(repStr, baseNum),
          bk * bm1,
          false
        );
      } else {
        val = parseSimpleReal(wStr + (fStr || repStr ? '.' + fStr : '') + expStr, baseNum);
      }
      let origRaw = s.slice(start, i).replace(/[_…]/g, '');
      if (baseNum === 11) origRaw = origRaw.replace(/a/g, 'A').replace(/[l6]/g, 'L');
      tokens.push({ type: 'num', val, origBase: baseNum, origRaw, spacedBefore });
      prevEnd = i;
      continue;
    }
    const ch = s[i];
    if (ch === '*' && s[i + 1] === '*') {
      tokens.push({ type: 'op', op: '^', spacedBefore });
      i += 2;
      prevEnd = i;
      continue;
    }
    if (ch === '+' || ch === '-' || ch === '^') {
      tokens.push({ type: 'op', op: ch, spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (ch === '*' || ch === '×' || ch === '·' || ch === '•' || ch === '⋅') {
      tokens.push({ type: 'op', op: '*', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (ch === '/' || ch === '÷') {
      const spaced = spacedBefore || /\s/.test(s[i + 1] || '');
      tokens.push({ type: 'op', op: '/', sym: ch, spaced, spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (ch === '!') {
      tokens.push({ type: 'fact', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (ch === '(') {
      tokens.push({ type: 'lparen', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', spacedBefore });
      i++;
      prevEnd = i;
      continue;
    }
    if (baseNum === 10 && (ch === 'a' || ch === 'A' || ch === 'l' || ch === 'L')) {
      throw Error('Буква «' + ch.toUpperCase() + '» используется в 11-ичной системе');
    }
    if (ch === '=') throw Error('Уберите знак «=» из середины выражения');
    throw Error('Знак «' + ch + '» не подходит');
  }
  return tokens;
}

export function parsePastedExpression(raw, baseNum) {
  const tokens = tokenizeExpr(raw, baseNum);
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const take = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().op === '+' || peek().op === '-')) {
      const op = take().op;
      const right = parseTerm();
      left = { type: 'bin', op, a: left, b: right, spaced: true };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (true) {
      const t = peek();
      if (!t) break;
      if (t.type === 'op' && (t.op === '*' || t.op === '/' || t.op === 'mod')) {
        take();
        const right = parseUnary();
        left = { type: 'bin', op: t.op, sym: t.sym, spaced: t.spaced, a: left, b: right };
        continue;
      }
      const prev = tokens[pos - 1];
      const canImp = (
        t.type === 'lparen' || t.type === 'imag' || t.type === 'pi' ||
        t.type === 'log' || t.type === 'sqrt' || (prev && prev.type === 'rparen' && t.type === 'num')
      );
      if (canImp) {
        left = { type: 'bin', op: '*', implicit: true, a: left, b: parseUnary() };
        continue;
      }
      break;
    }
    return left;
  }

  function parseUnary() {
    const t = peek();
    if (t && t.type === 'op' && (t.op === '+' || t.op === '-')) {
      take();
      return { type: 'un', op: t.op, a: parseUnary() };
    }
    if (t && t.type === 'sqrt') {
      take();
      return { type: 'sqrt', a: parseUnary() };
    }
    return parsePow();
  }

  function parsePow() {
    const base = parsePostfix();
    if (peek() && peek().type === 'op' && peek().op === '^') {
      take();
      return { type: 'pow', base, exp: parseUnary() };
    }
    return base;
  }

  function parsePostfix() {
    let node = parsePrimary();
    while (peek()) {
      if (peek().type === 'fact') {
        take();
        node = { type: 'fact', arg: node };
      } else if (peek().type === 'sup') {
        const s = take();
        const negExp = s.val.num < 0n;
        const absVal = negExp ? neg(s.val) : s.val;
        const expAst = negExp
          ? { type: 'un', op: '-', a: { type: 'num', val: absVal, origBase: baseNum, origRaw: s.origRaw.slice(1) } }
          : { type: 'num', val: absVal, origBase: baseNum, origRaw: s.origRaw.replace(/^\+/, '') };
        node = { type: 'pow', base: node, exp: expAst, sup: true };
      } else {
        break;
      }
    }
    return node;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) throw Error('Незавершённое выражение');
    if (t.type === 'num') {
      take();
      return { type: 'num', val: t.val, origBase: t.origBase, origRaw: t.origRaw };
    }
    if (t.type === 'imag') {
      take();
      return { type: 'imag' };
    }
    if (t.type === 'pi') {
      take();
      return { type: 'pi' };
    }
    if (t.type === 'lparen') {
      take();
      if (peek() && peek().type === 'rparen') throw Error('Пустые скобки');
      const inner = parseExpr();
      if (!peek() || peek().type !== 'rparen') throw Error('Не хватает закрывающей скобки «)»');
      take();
      return { type: 'paren', a: inner };
    }
    if (t.type === 'log') {
      take();
      const base = parsePrimary();
      if (!peek() || peek().type !== 'lparen') throw Error('После log_y напишите аргумент в скобках');
      take();
      if (peek() && peek().type === 'rparen') throw Error('Пустые скобки');
      const arg = parseExpr();
      if (!peek() || peek().type !== 'rparen') throw Error('Не хватает закрывающей скобки «)»');
      take();
      return { type: 'log', base, arg };
    }
    if (t.type === 'rparen') throw Error('Лишняя закрывающая скобка «)»');
    if (t.type === 'op') throw Error('Неожиданный знак «' + t.op + '»');
    if (t.type === 'fact' || t.type === 'sup') throw Error('Перед знаком степени или «!» должно быть число');
    throw Error('Проверьте выражение');
  }

  const ast = parseExpr();
  if (pos < tokens.length) {
    const rest = tokens[pos];
    if (rest.type === 'rparen') throw Error('Лишняя закрывающая скобка «)»');
    if (rest.type === 'num') throw Error('Не хватает знака перед числом');
    throw Error('Проверьте выражение');
  }

  function evalAst(n) {
    switch (n.type) {
      case 'num': return cx(n.val);
      case 'imag': return CI;
      case 'pi': return PI;
      case 'un': return n.op === '-' ? cNeg(evalAst(n.a)) : evalAst(n.a);
      case 'sqrt': return cSqrt(evalAst(n.a));
      case 'fact': return cFactorial(evalAst(n.arg));
      case 'pow': return cPower(evalAst(n.base), evalAst(n.exp));
      case 'log': return logBase(evalAst(n.base), evalAst(n.arg));
      case 'paren': return evalAst(n.a);
      case 'bin': return calc(evalAst(n.a), n.op, evalAst(n.b));
    }
  }

  const needWrap = (n) => n.type === 'un' || n.type === 'pow' || n.type === 'bin';

  function astToHtml(n) {
    switch (n.type) {
      case 'num': return formatBase11(cx(n.val));
      case 'imag': return '<span class="imag-unit">i</span>';
      case 'pi': return 'π';
      case 'un': return (n.op === '-' ? MINUS_GLYPH : '+') + astToHtml(n.a);
      case 'sqrt': return '√' + (needWrap(n.a) ? '(' + astToHtml(n.a) + ')' : astToHtml(n.a));
      case 'fact': return (needWrap(n.arg) ? '(' + astToHtml(n.arg) + ')' : astToHtml(n.arg)) + '!';
      case 'paren': return '(' + astToHtml(n.a) + ')';
      case 'log': return 'log<sub>' + astToHtml(n.base) + '</sub>(' + astToHtml(n.arg) + ')';
      case 'pow': {
        const bH = needWrap(n.base) ? '(' + astToHtml(n.base) + ')' : astToHtml(n.base);
        const eCore = n.exp.type === 'paren' ? n.exp.a : n.exp;
        const simpleSup = eCore.type === 'num' || (eCore.type === 'un' && eCore.a.type === 'num');
        return simpleSup ? bH + '<sup>' + astToHtml(eCore) + '</sup>' : bH + ' ^ ' + astToHtml(n.exp);
      }
      case 'bin': {
        if (n.op === '*' && n.implicit && n.b.type === 'imag') {
          return astToHtml(n.a) + '<span class="imag-unit">i</span>';
        }
        if (n.op === '/' && n.sym === '/' && !n.spaced && n.a.type === 'num' && n.b.type === 'num') {
          return astToHtml(n.a) + '/' + astToHtml(n.b);
        }
        const sym = { '+': ' + ', '-': ' ' + MINUS_GLYPH + ' ', '*': ' × ', '/': ' ÷ ', mod: ' mod ' }[n.op];
        return astToHtml(n.a) + sym + astToHtml(n.b);
      }
    }
  }

  function astToPlain(n, base) {
    switch (n.type) {
      case 'num': return (base === n.origBase && n.origRaw) ? n.origRaw : formatPlainExprReal(n.val, base);
      case 'imag': return 'i';
      case 'pi': return 'pi';
      case 'un': return (n.op === '-' ? '-' : '+') + astToPlain(n.a, base);
      case 'sqrt': return '√' + (needWrap(n.a) ? '(' + astToPlain(n.a, base) + ')' : astToPlain(n.a, base));
      case 'fact': return (needWrap(n.arg) ? '(' + astToPlain(n.arg, base) + ')' : astToPlain(n.arg, base)) + '!';
      case 'paren': return '(' + astToPlain(n.a, base) + ')';
      case 'log': return 'log_' + (needWrap(n.base) ? '(' + astToPlain(n.base, base) + ')' : astToPlain(n.base, base)) + '(' + astToPlain(n.arg, base) + ')';
      case 'pow': {
        const bS = needWrap(n.base) ? '(' + astToPlain(n.base, base) + ')' : astToPlain(n.base, base);
        const eS = needWrap(n.exp) ? '(' + astToPlain(n.exp, base) + ')' : astToPlain(n.exp, base);
        return bS + '^' + eS;
      }
      case 'bin': {
        if (n.op === '*' && n.implicit && n.b.type === 'imag') return astToPlain(n.a, base) + 'i';
        if (n.op === '/' && n.sym === '/' && !n.spaced && n.a.type === 'num' && n.b.type === 'num') {
          return astToPlain(n.a, base) + '/' + astToPlain(n.b, base);
        }
        const sym = { '+': ' + ', '-': ' - ', '*': ' * ', '/': ' / ', mod: ' mod ' }[n.op];
        return astToPlain(n.a, base) + sym + astToPlain(n.b, base);
      }
    }
  }

  const isUReal = (n) => n.type === 'num' || (n.type === 'bin' && n.op === '/' && n.sym === '/' && !n.spaced && n.a.type === 'num' && n.b.type === 'num');
  const isSReal = (n) => isUReal(n) || (n.type === 'un' && (n.op === '+' || n.op === '-') && isUReal(n.a));
  const isUImag = (n) => n.type === 'imag' || (n.type === 'bin' && n.op === '*' && n.implicit && isUReal(n.a) && n.b.type === 'imag');
  const isSImag = (n) => isUImag(n) || (n.type === 'un' && (n.op === '+' || n.op === '-') && isUImag(n.a));
  const isLiteral = isSReal(ast) || isSImag(ast) || (ast.type === 'bin' && (ast.op === '+' || ast.op === '-') && isSReal(ast.a) && isUImag(ast.b));

  let value;
  try {
    value = evalAst(ast);
  } catch (e) {
    throw Error(ERR_TEXT[e.message] || e.message);
  }
  return {
    ast,
    value,
    isLiteral,
    isPi: ast.type === 'pi',
    html: astToHtml(ast),
    p10: astToPlain(ast, 10),
    p11: astToPlain(ast, 11),
  };
}