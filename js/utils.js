(function (root) {
  'use strict';

  var toastTimer = null;

  function showToast(message) {
    if (typeof document === 'undefined') return;
    var toast = document.getElementById('app-toast');
    var toastText = document.getElementById('app-toast-text');
    if (!toast || !toastText) return;

    toastText.textContent = message;
    toast.hidden = false;

    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      toast.hidden = true;
    }, 2400);
  }

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true;
        },
        function () {
          return fallbackCopy(text);
        }
      );
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    if (typeof document === 'undefined') return false;
    var textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    var ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(textarea);
    return ok;
  }

  function formatNumber(num, maxDecimals) {
    if (typeof maxDecimals !== 'number') maxDecimals = 4;
    if (!Number.isFinite(num)) return '—';
    var cleaned = Math.abs(num) < 1e-12 ? 0 : Number(num.toFixed(8));
    return new Intl.NumberFormat('en-US', {
      maximumFractionDigits: maxDecimals
    }).format(cleaned);
  }

  function countWordsAndChars(text) {
    var value = String(text || '');
    var chars = value.length;
    var trimmed = value.trim();
    var words = trimmed ? trimmed.split(/\s+/).length : 0;
    return { chars: chars, words: words };
  }

  function createCheckSvg() {
    return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Utils = {
    showToast: showToast,
    copyToClipboard: copyToClipboard,
    formatNumber: formatNumber,
    countWordsAndChars: countWordsAndChars,
    createCheckSvg: createCheckSvg
  };
})(typeof window !== 'undefined' ? window : globalThis);
