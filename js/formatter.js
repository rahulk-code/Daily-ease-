(function (root) {
  'use strict';

  var ACTION_LABELS = {
    upper: 'UPPERCASE',
    lower: 'lowercase',
    title: 'Title Case',
    spaces: 'Extra Spaces Removed',
    duplicates: 'Duplicate Lines Removed',
    blanks: 'Blank Lines Removed'
  };

  function formatText(action, input) {
    var text = String(input || '');

    switch (action) {
      case 'upper':
        return text.toUpperCase();

      case 'lower':
        return text.toLowerCase();

      case 'title':
        return text.toLowerCase().replace(/(^|[\s(\["\/-])(['"]?[a-z])/g, function (_, prefix, wordStart) {
          return prefix + wordStart.toUpperCase();
        });

      case 'spaces':
        return text
          .split(/\r?\n/)
          .map(function (line) {
            return line.replace(/[ \t]+/g, ' ').trim();
          })
          .join('\n');

      case 'duplicates': {
        var lines = text.split(/\r?\n/);
        var seen = new Set();
        var unique = [];
        for (var i = 0; i < lines.length; i++) {
          if (!seen.has(lines[i])) {
            seen.add(lines[i]);
            unique.push(lines[i]);
          }
        }
        return unique.join('\n');
      }

      case 'blanks':
        return text
          .split(/\r?\n/)
          .filter(function (line) {
            return line.trim().length > 0;
          })
          .join('\n');

      default:
        return text;
    }
  }

  function initTextFormatter() {
    if (typeof document === 'undefined') return;

    var inputEl = document.getElementById('fmt-input');
    var outputEl = document.getElementById('fmt-output');
    var inputCountsEl = document.getElementById('fmt-input-counts');
    var outputCountsEl = document.getElementById('fmt-output-counts');
    var appliedBadgeEl = document.getElementById('fmt-applied-badge');
    var resetOutputBtn = document.getElementById('fmt-reset-output-btn');
    var copyBtn = document.getElementById('fmt-copy-btn');
    var clearBtn = document.getElementById('fmt-clear-btn');
    var copyFeedbackEl = document.getElementById('fmt-copy-feedback');
    var formatButtons = document.querySelectorAll('[data-fmt]');

    var hasFormatted = false;
    var copyTimer = null;

    function updateCounts() {
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;
      var inStats = Utils.countWordsAndChars(inputEl.value);
      var outStats = Utils.countWordsAndChars(outputEl.value);
      inputCountsEl.textContent = inStats.chars + ' chars · ' + inStats.words + ' words';
      outputCountsEl.textContent = outStats.chars + ' chars · ' + outStats.words + ' words';
    }

    function clearActiveButtonState() {
      formatButtons.forEach(function (btn) {
        btn.classList.remove('active-action');
      });
    }

    inputEl.addEventListener('input', function () {
      hasFormatted = false;
      appliedBadgeEl.hidden = true;
      resetOutputBtn.hidden = true;
      clearActiveButtonState();
      updateCounts();
    });

    formatButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-fmt');
        var sourceText = hasFormatted ? outputEl.value : inputEl.value;

        if (!inputEl.value && !outputEl.value) {
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.showToast('Enter text in Original Text first');
          }
          inputEl.focus();
          return;
        }

        var result = formatText(action, sourceText);
        outputEl.value = result;
        hasFormatted = true;

        clearActiveButtonState();
        btn.classList.add('active-action');

        appliedBadgeEl.textContent = ACTION_LABELS[action] || 'Formatted';
        appliedBadgeEl.hidden = false;
        resetOutputBtn.hidden = false;
        updateCounts();
      });
    });

    resetOutputBtn.addEventListener('click', function () {
      outputEl.value = inputEl.value;
      hasFormatted = false;
      appliedBadgeEl.hidden = true;
      resetOutputBtn.hidden = true;
      clearActiveButtonState();
      updateCounts();
    });

    copyBtn.addEventListener('click', function () {
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;

      if (!outputEl.value) {
        Utils.showToast('Nothing to copy yet');
        return;
      }

      Utils.copyToClipboard(outputEl.value).then(function (ok) {
        if (!ok) return;
        copyFeedbackEl.hidden = false;
        if (copyTimer) clearTimeout(copyTimer);
        copyTimer = setTimeout(function () {
          copyFeedbackEl.hidden = true;
        }, 2500);
        Utils.showToast('Formatted text copied');
      });
    });

    clearBtn.addEventListener('click', function () {
      inputEl.value = '';
      outputEl.value = '';
      hasFormatted = false;
      appliedBadgeEl.hidden = true;
      resetOutputBtn.hidden = true;
      clearActiveButtonState();
      updateCounts();
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Text formatter cleared');
      }
    });

    updateCounts();
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Formatter = {
    formatText: formatText,
    init: initTextFormatter
  };
})(typeof window !== 'undefined' ? window : globalThis);
