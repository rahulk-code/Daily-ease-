(function (root) {
  'use strict';

  var Utils = (root.DailyToolkit && root.DailyToolkit.Utils) || {
    formatNumber: function (n) {
      return String(Number(n.toFixed(4)));
    }
  };

  /**
   * Pure percentage calculation across the three supported modes.
   * Returns { status: 'empty' | 'error' | 'ok', value, formatted, formula, badge, badgeType }
   */
  function calculatePercentage(mode, rawA, rawB) {
    var strA = rawA === null || rawA === undefined ? '' : String(rawA).trim();
    var strB = rawB === null || rawB === undefined ? '' : String(rawB).trim();

    if (strA === '' && strB === '') {
      return {
        status: 'empty',
        value: null,
        formatted: '—',
        formula: 'Enter values to calculate instantly',
        message: ''
      };
    }

    if (strA === '' || strB === '') {
      return {
        status: 'incomplete',
        value: null,
        formatted: '—',
        formula: 'Enter both values to see the result',
        message: ''
      };
    }

    var a = Number(strA);
    var b = Number(strB);

    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      return {
        status: 'error',
        value: null,
        formatted: 'Invalid',
        formula: 'Please enter valid numeric values',
        message: 'Please enter valid numbers in both fields.'
      };
    }

    if (mode === 'percentOf') {
      var res1 = (a / 100) * b;
      return {
        status: 'ok',
        value: res1,
        formatted: Utils.formatNumber(res1, 4),
        formula: Utils.formatNumber(a, 4) + '% of ' + Utils.formatNumber(b, 4) + ' = ' + Utils.formatNumber(res1, 4),
        badge: null,
        badgeType: null
      };
    }

    if (mode === 'whatPercent') {
      if (b === 0) {
        return {
          status: 'error',
          value: null,
          formatted: 'Undefined',
          formula: 'Cannot divide by zero',
          message: 'Total value (Y) cannot be zero (division by zero).'
        };
      }
      var res2 = (a / b) * 100;
      return {
        status: 'ok',
        value: res2,
        formatted: Utils.formatNumber(res2, 4) + '%',
        formula: Utils.formatNumber(a, 4) + ' ÷ ' + Utils.formatNumber(b, 4) + ' × 100 = ' + Utils.formatNumber(res2, 4) + '%',
        badge: null,
        badgeType: null
      };
    }

    if (mode === 'percentChange') {
      if (a === 0) {
        return {
          status: 'error',
          value: null,
          formatted: 'Undefined',
          formula: 'Original value cannot be 0',
          message: 'Original value cannot be zero when calculating percentage change.'
        };
      }
      var diff = b - a;
      var pctChange = (diff / Math.abs(a)) * 100;
      var sign = pctChange > 0 ? '+' : '';
      var badge = 'No Change';
      var badgeType = 'neutral';
      if (pctChange > 0) {
        badge = 'Increase';
        badgeType = 'increase';
      } else if (pctChange < 0) {
        badge = 'Decrease';
        badgeType = 'decrease';
      }
      var diffSign = diff > 0 ? '+' : '';
      return {
        status: 'ok',
        value: pctChange,
        formatted: sign + Utils.formatNumber(pctChange, 4) + '%',
        formula: 'Change of ' + diffSign + Utils.formatNumber(diff, 4) + ' from ' + Utils.formatNumber(a, 4) + ' to ' + Utils.formatNumber(b, 4),
        badge: badge,
        badgeType: badgeType
      };
    }

    return {
      status: 'error',
      value: null,
      formatted: '—',
      formula: 'Unsupported calculation mode',
      message: 'Unsupported calculation mode.'
    };
  }

  function initPercentageCalculator() {
    if (typeof document === 'undefined') return;

    var modeButtons = document.querySelectorAll('[data-pct-mode]');
    var fieldContainers = {
      percentOf: document.getElementById('pct-fields-percentOf'),
      whatPercent: document.getElementById('pct-fields-whatPercent'),
      percentChange: document.getElementById('pct-fields-percentChange')
    };

    var inputs = {
      percentOf: [
        document.getElementById('pct-of-percent'),
        document.getElementById('pct-of-value')
      ],
      whatPercent: [
        document.getElementById('pct-what-part'),
        document.getElementById('pct-what-total')
      ],
      percentChange: [
        document.getElementById('pct-change-from'),
        document.getElementById('pct-change-to')
      ]
    };

    var resultCard = document.getElementById('pct-result-card');
    var resultLabel = document.getElementById('pct-result-label');
    var resultBadge = document.getElementById('pct-result-badge');
    var resultValue = document.getElementById('pct-result-value');
    var resultFormula = document.getElementById('pct-result-formula');
    var validationBanner = document.getElementById('pct-validation');
    var validationText = document.getElementById('pct-validation-text');
    var resetBtn = document.getElementById('pct-reset-btn');

    var modeLabels = {
      percentOf: 'Calculated Amount',
      whatPercent: 'Calculated Percentage',
      percentChange: 'Percentage Change'
    };

    var activeMode = 'percentOf';

    function render() {
      var pair = inputs[activeMode];
      var out = calculatePercentage(activeMode, pair[0].value, pair[1].value);

      resultLabel.textContent = modeLabels[activeMode];
      resultValue.textContent = out.formatted;
      resultFormula.textContent = out.formula;

      resultCard.classList.toggle('is-error', out.status === 'error');

      if (out.status === 'ok' && out.badge) {
        resultBadge.textContent = out.badge;
        resultBadge.className = 'result-badge badge-' + out.badgeType;
        resultBadge.hidden = false;
      } else {
        resultBadge.hidden = true;
      }

      if (out.status === 'error' && out.message) {
        validationText.textContent = out.message;
        validationBanner.hidden = false;
      } else {
        validationBanner.hidden = true;
      }
    }

    function setMode(nextMode) {
      activeMode = nextMode;
      modeButtons.forEach(function (btn) {
        var isMatch = btn.getAttribute('data-pct-mode') === nextMode;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });

      Object.keys(fieldContainers).forEach(function (key) {
        var isActive = key === nextMode;
        fieldContainers[key].hidden = !isActive;
        fieldContainers[key].classList.toggle('active', isActive);
      });

      render();
    }

    modeButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setMode(btn.getAttribute('data-pct-mode'));
      });
    });

    Object.keys(inputs).forEach(function (mode) {
      inputs[mode].forEach(function (el) {
        el.addEventListener('input', render);
      });
    });

    resetBtn.addEventListener('click', function () {
      var activeView = document.getElementById('calc-view-standard');
      if (activeView && !activeView.hidden && stdCalcApi) {
        stdCalcApi.clear();
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('Calculator cleared');
        }
        return;
      }
      Object.keys(inputs).forEach(function (mode) {
        inputs[mode].forEach(function (el) {
          el.value = '';
        });
      });
      render();
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Percentage calculator reset');
      }
    });

    // Mode switcher between Standard Calculator and Percentage Calculator
    var viewButtons = document.querySelectorAll('[data-calc-view]');
    var stdViewEl = document.getElementById('calc-view-standard');
    var pctViewEl = document.getElementById('calc-view-percentage');
    var activeCalcView = 'standard';

    function setCalcView(view) {
      activeCalcView = view === 'percentage' ? 'percentage' : 'standard';
      viewButtons.forEach(function (btn) {
        var isMatch = btn.getAttribute('data-calc-view') === activeCalcView;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });
      if (stdViewEl) stdViewEl.hidden = activeCalcView !== 'standard';
      if (pctViewEl) pctViewEl.hidden = activeCalcView !== 'percentage';
    }

    viewButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setCalcView(btn.getAttribute('data-calc-view'));
      });
    });

    var stdCalcApi = initStandardCalculator(function () {
      var panel = document.getElementById('panel-percentage');
      return panel && !panel.hidden && activeCalcView === 'standard';
    });

    render();
  }

  /**
   * Evaluates a list of tokens [number, op, number, op, ...] with standard operator precedence:
   * ^ (right-associative) > *, / > +, -
   */
  function evaluateTokens(tokens) {
    if (!tokens || tokens.length === 0) return { ok: true, value: 0 };

    // Copy array
    var arr = tokens.slice();

    // 1. Power (^) - right-associative
    for (var i = arr.length - 2; i >= 1; i -= 2) {
      if (arr[i] === '^') {
        var base = arr[i - 1];
        var exp = arr[i + 1];
        var powVal = Math.pow(base, exp);
        if (!Number.isFinite(powVal)) {
          return { ok: false, error: 'Result is undefined or too large' };
        }
        arr.splice(i - 1, 3, powVal);
      }
    }

    // 2. Multiplication (*) and Division (/) - left-to-right
    var j = 1;
    while (j < arr.length) {
      var op = arr[j];
      if (op === '*' || op === '/') {
        var left = arr[j - 1];
        var right = arr[j + 1];
        if (op === '/' && right === 0) {
          return { ok: false, error: 'Cannot divide by zero' };
        }
        var res = op === '*' ? left * right : left / right;
        if (!Number.isFinite(res)) {
          return { ok: false, error: 'Calculation overflow' };
        }
        arr.splice(j - 1, 3, res);
      } else {
        j += 2;
      }
    }

    // 3. Addition (+) and Subtraction (-) - left-to-right
    var total = arr[0];
    for (var k = 1; k < arr.length; k += 2) {
      var addOp = arr[k];
      var rhs = arr[k + 1];
      if (addOp === '+') total += rhs;
      else if (addOp === '-') total -= rhs;
    }

    if (!Number.isFinite(total)) {
      return { ok: false, error: 'Calculation overflow' };
    }
    var cleaned = Math.abs(total) < 1e-12 ? 0 : Number(total.toPrecision(12));
    return { ok: true, value: cleaned };
  }

  function formatCalcDisplay(num) {
    if (!Number.isFinite(num)) return 'Error';
    var cleaned = Math.abs(num) < 1e-12 ? 0 : Number(num.toPrecision(12));
    var str = String(cleaned);
    if (str.length > 16) {
      return cleaned.toExponential(6);
    }
    return str;
  }

  function opSymbol(op) {
    if (op === '*') return '×';
    if (op === '/') return '÷';
    if (op === '-') return '−';
    return op;
  }

  function createStandardCalculator() {
    var state = {
      tokens: [],
      currentInput: '0',
      waitingForOperand: false,
      justEvaluated: false,
      historyText: '',
      error: ''
    };

    function clearError() {
      state.error = '';
    }

    function clear() {
      state.tokens = [];
      state.currentInput = '0';
      state.waitingForOperand = false;
      state.justEvaluated = false;
      state.historyText = '';
      state.error = '';
    }

    function inputDigit(digit) {
      clearError();
      if (state.justEvaluated) {
        state.tokens = [];
        state.historyText = '';
        state.currentInput = digit;
        state.justEvaluated = false;
        state.waitingForOperand = false;
        return;
      }
      if (state.waitingForOperand) {
        state.currentInput = digit;
        state.waitingForOperand = false;
        return;
      }
      if (state.currentInput === '0') {
        state.currentInput = digit;
      } else if (state.currentInput === '-0') {
        state.currentInput = '-' + digit;
      } else if (state.currentInput.replace('-', '').length < 16) {
        state.currentInput += digit;
      }
    }

    function inputDecimal() {
      clearError();
      if (state.justEvaluated) {
        state.tokens = [];
        state.historyText = '';
        state.currentInput = '0.';
        state.justEvaluated = false;
        state.waitingForOperand = false;
        return;
      }
      if (state.waitingForOperand) {
        state.currentInput = '0.';
        state.waitingForOperand = false;
        return;
      }
      if (state.currentInput.indexOf('.') === -1) {
        state.currentInput += '.';
      }
    }

    function backspace() {
      clearError();
      if (state.justEvaluated || state.waitingForOperand) {
        return;
      }
      if (state.currentInput.length <= 1 || (state.currentInput.length === 2 && state.currentInput[0] === '-')) {
        state.currentInput = '0';
      } else {
        state.currentInput = state.currentInput.slice(0, -1);
      }
    }

    function applyUnary(action) {
      clearError();
      var val = Number(state.currentInput);
      if (!Number.isFinite(val)) {
        state.error = 'Invalid input';
        return;
      }
      var res;
      if (action === 'negate') {
        if (state.currentInput === '0') return;
        state.currentInput = state.currentInput[0] === '-'
          ? state.currentInput.slice(1)
          : '-' + state.currentInput;
        return;
      }
      if (action === 'percent') {
        if (state.tokens.length >= 2) {
          var prevVal = state.tokens[state.tokens.length - 2];
          var prevOp = state.tokens[state.tokens.length - 1];
          if (prevOp === '+' || prevOp === '-') {
            res = prevVal * (val / 100);
          } else {
            res = val / 100;
          }
        } else {
          res = val / 100;
        }
      } else if (action === 'square') {
        res = val * val;
      } else if (action === 'sqrt') {
        if (val < 0) {
          state.error = 'Cannot take square root of negative number';
          return;
        }
        res = Math.sqrt(val);
      } else if (action === 'reciprocal') {
        if (val === 0) {
          state.error = 'Cannot divide by zero';
          return;
        }
        res = 1 / val;
      } else {
        return;
      }

      if (!Number.isFinite(res)) {
        state.error = 'Calculation overflow';
        return;
      }
      state.currentInput = formatCalcDisplay(res);
      state.waitingForOperand = false;
      state.justEvaluated = false;
    }

    function inputOperator(op) {
      clearError();
      if (state.justEvaluated) {
        state.tokens = [Number(state.currentInput), op];
        state.justEvaluated = false;
        state.waitingForOperand = true;
        state.historyText = formatCalcDisplay(state.tokens[0]) + ' ' + opSymbol(op);
        return;
      }

      if (state.waitingForOperand && state.tokens.length >= 2) {
        state.tokens[state.tokens.length - 1] = op;
      } else {
        var val = Number(state.currentInput);
        if (!Number.isFinite(val)) {
          state.error = 'Invalid input';
          return;
        }
        state.tokens.push(val);
        state.tokens.push(op);
      }

      state.waitingForOperand = true;
      state.historyText = state.tokens.map(function (t, idx) {
        return idx % 2 === 1 ? opSymbol(t) : formatCalcDisplay(t);
      }).join(' ');
    }

    function equals() {
      clearError();
      if (state.tokens.length === 0) {
        state.justEvaluated = true;
        return;
      }

      var exprTokens = state.tokens.slice();
      if (!state.waitingForOperand) {
        var val = Number(state.currentInput);
        if (!Number.isFinite(val)) {
          state.error = 'Invalid input';
          return;
        }
        exprTokens.push(val);
      } else {
        // Trailing operator with no second operand: use currentInput
        exprTokens.push(Number(state.currentInput));
      }

      var result = evaluateTokens(exprTokens);
      if (!result.ok) {
        state.error = result.error;
        return;
      }

      state.historyText = exprTokens.map(function (t, idx) {
        return idx % 2 === 1 ? opSymbol(t) : formatCalcDisplay(t);
      }).join(' ') + ' =';
      state.currentInput = formatCalcDisplay(result.value);
      state.tokens = [];
      state.waitingForOperand = false;
      state.justEvaluated = true;
    }

    function pasteText(rawText) {
      clearError();
      var cleaned = String(rawText || '')
        .trim()
        .replace(/[\u2212\u2013\u2014]/g, '-')
        .replace(/[×xX]/g, '*')
        .replace(/÷/g, '/')
        .replace(/[$₹€£¥,\s]/g, '');

      if (!cleaned) {
        state.error = 'Clipboard is empty';
        return { ok: false, error: state.error };
      }

      // Check percentage paste like "15%"
      if (/^[+-]?(\d+\.?\d*|\.\d+)%$/.test(cleaned)) {
        var pctNum = Number(cleaned.slice(0, -1));
        if (Number.isFinite(pctNum)) {
          if (state.justEvaluated) {
            state.tokens = [];
            state.historyText = '';
          }
          state.currentInput = formatCalcDisplay(pctNum);
          state.waitingForOperand = false;
          state.justEvaluated = false;
          applyUnary('percent');
          return { ok: true, value: state.currentInput };
        }
      }

      // Check single numeric value like "1234.56" or "-89.5"
      if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) {
        var num = Number(cleaned);
        if (!Number.isFinite(num)) {
          state.error = 'Pasted number is too large';
          return { ok: false, error: state.error };
        }
        if (state.justEvaluated) {
          state.tokens = [];
          state.historyText = '';
        }
        state.currentInput = formatCalcDisplay(num);
        state.waitingForOperand = false;
        state.justEvaluated = false;
        return { ok: true, value: state.currentInput };
      }

      // Check simple arithmetic expression like "120+45*2"
      var tokenMatches = cleaned.match(/^[+-]?(\d+\.?\d*|\.\d+)([+\-*/^][+-]?(\d+\.?\d*|\.\d+))+$/);
      if (tokenMatches) {
        var exprTokens = [];
        var re = /([+-]?(?:\d+\.?\d*|\.\d+))|([+\-*/^])/g;
        var idx = 0;
        while (idx < cleaned.length) {
          // Alternate number and operator
          if (exprTokens.length % 2 === 0) {
            var numMatch = /^[+-]?(\d+\.?\d*|\.\d+)/.exec(cleaned.slice(idx));
            if (!numMatch) break;
            exprTokens.push(Number(numMatch[0]));
            idx += numMatch[0].length;
          } else {
            var opChar = cleaned[idx];
            if ('+-*/^'.indexOf(opChar) === -1) break;
            exprTokens.push(opChar);
            idx += 1;
          }
        }
        if (idx === cleaned.length && exprTokens.length >= 3 && exprTokens.length % 2 === 1) {
          var evalRes = evaluateTokens(exprTokens);
          if (!evalRes.ok) {
            state.error = evalRes.error;
            return { ok: false, error: state.error };
          }
          state.historyText = exprTokens.map(function (t, tIdx) {
            return tIdx % 2 === 1 ? opSymbol(t) : formatCalcDisplay(t);
          }).join(' ') + ' =';
          state.currentInput = formatCalcDisplay(evalRes.value);
          state.tokens = [];
          state.waitingForOperand = false;
          state.justEvaluated = true;
          return { ok: true, value: state.currentInput };
        }
      }

      state.error = 'Pasted text is not a valid number';
      return { ok: false, error: state.error };
    }

    return {
      getState: function () { return state; },
      clear: clear,
      inputDigit: inputDigit,
      inputDecimal: inputDecimal,
      backspace: backspace,
      applyUnary: applyUnary,
      inputOperator: inputOperator,
      equals: equals,
      pasteText: pasteText
    };
  }

  function initStandardCalculator(isActiveFn) {
    var displayEl = document.getElementById('std-calc-display');
    var historyEl = document.getElementById('std-calc-history');
    var errorEl = document.getElementById('std-calc-error');
    var gridEl = document.getElementById('std-calc-grid');
    var pasteBtn = document.getElementById('std-calc-paste-btn');
    if (!displayEl || !gridEl) return null;

    var calc = createStandardCalculator();

    function renderStd() {
      var st = calc.getState();
      if (displayEl.tagName === 'INPUT') {
        displayEl.value = st.currentInput;
      } else {
        displayEl.textContent = st.currentInput;
      }
      historyEl.innerHTML = st.historyText ? st.historyText : '&nbsp;';
      if (st.error) {
        errorEl.textContent = st.error;
        errorEl.hidden = false;
      } else {
        errorEl.hidden = true;
      }
    }

    function handlePastedString(raw) {
      var res = calc.pasteText(raw);
      renderStd();
      if (res.ok && root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Pasted ' + res.value);
      }
    }

    gridEl.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-calc-digit], button[data-calc-op], button[data-calc-action]');
      if (!btn) return;
      var digit = btn.getAttribute('data-calc-digit');
      var op = btn.getAttribute('data-calc-op');
      var action = btn.getAttribute('data-calc-action');

      if (digit !== null) {
        calc.inputDigit(digit);
      } else if (op !== null) {
        calc.inputOperator(op);
      } else if (action === 'decimal') {
        calc.inputDecimal();
      } else if (action === 'backspace') {
        calc.backspace();
      } else if (action === 'clear') {
        calc.clear();
      } else if (action === 'equals') {
        calc.equals();
      } else if (action) {
        calc.applyUnary(action);
      }
      renderStd();
    });

    displayEl.addEventListener('paste', function (e) {
      e.preventDefault();
      var text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      handlePastedString(text);
    });

    displayEl.addEventListener('input', function () {
      // Fallback for mobile virtual keyboards or direct edit
      var raw = displayEl.value;
      var res = calc.pasteText(raw);
      if (res.ok) {
        renderStd();
      } else {
        renderStd();
      }
    });

    if (pasteBtn) {
      pasteBtn.addEventListener('click', function () {
        if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(
            function (text) {
              handlePastedString(text);
            },
            function () {
              displayEl.focus();
              if (displayEl.select) displayEl.select();
              if (root.DailyToolkit && root.DailyToolkit.Utils) {
                root.DailyToolkit.Utils.showToast('Press Ctrl+V in the display slot to paste');
              }
            }
          );
        } else {
          displayEl.focus();
          if (displayEl.select) displayEl.select();
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.showToast('Press Ctrl+V in the display slot to paste');
          }
        }
      });
    }

    document.addEventListener('paste', function (e) {
      if (!isActiveFn()) return;
      if (e.target === displayEl) return; // Handled on displayEl directly
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      var text = (e.clipboardData && e.clipboardData.getData('text')) || '';
      if (text) {
        e.preventDefault();
        handlePastedString(text);
      }
    });

    document.addEventListener('keydown', function (e) {
      if (!isActiveFn()) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (e.target !== displayEl && (tag === 'input' || tag === 'textarea' || tag === 'select')) return;

      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        calc.inputDigit(e.key);
        renderStd();
      } else if (e.key === '.') {
        e.preventDefault();
        calc.inputDecimal();
        renderStd();
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/' || e.key === '^') {
        e.preventDefault();
        calc.inputOperator(e.key);
        renderStd();
      } else if (e.key === '%') {
        e.preventDefault();
        calc.applyUnary('percent');
        renderStd();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        calc.equals();
        renderStd();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        calc.backspace();
        renderStd();
      } else if (e.key === 'Escape' || e.key === 'Delete') {
        e.preventDefault();
        calc.clear();
        renderStd();
      } else if (e.target === displayEl && e.key.length === 1) {
        // Prevent non-numeric letters from typing into the calculator slot
        e.preventDefault();
      }
    });

    renderStd();
    return {
      clear: function () {
        calc.clear();
        renderStd();
      }
    };
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Percentage = {
    calculatePercentage: calculatePercentage,
    createStandardCalculator: createStandardCalculator,
    evaluateTokens: evaluateTokens,
    init: initPercentageCalculator
  };
})(typeof window !== 'undefined' ? window : globalThis);
