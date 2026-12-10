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
    return '<svg class="pdd-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  }

  function createChevronSvg() {
    return '<svg class="pdd-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  }

  /**
   * Shared singleton portal menu controller for premium custom dropdowns across all utilities.
   */
  var activeMenuPortal = null;

  function closeActiveDropdownMenu(returnFocus) {
    if (!activeMenuPortal) return;
    var portal = activeMenuPortal;
    activeMenuPortal = null;

    if (portal.menuEl && portal.menuEl.parentNode) {
      portal.menuEl.parentNode.removeChild(portal.menuEl);
    }
    if (portal.triggerEl) {
      portal.triggerEl.classList.remove('is-open');
      portal.triggerEl.setAttribute('aria-expanded', 'false');
      if (returnFocus) {
        portal.triggerEl.focus();
      }
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('mousedown', portal.onDocMouseDown, true);
      document.removeEventListener('keydown', portal.onDocKeyDown, true);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', portal.onViewportChange);
      window.removeEventListener('scroll', portal.onScroll, true);
    }
  }

  function normalizeDropdownOption(opt) {
    if (typeof opt === 'string') {
      return { value: opt, label: opt, dotClass: '', optionClass: '' };
    }
    return {
      value: opt.value,
      label: opt.label !== undefined ? opt.label : opt.value,
      dotClass: opt.dotClass || '',
      optionClass: opt.optionClass || ''
    };
  }

  function defaultStatusClass(status) {
    if (status === 'Done') return 'status-done';
    if (status === 'N/A') return 'status-na';
    return 'status-not-done';
  }

  function createPremiumDropdown(config) {
    var variant = config.variant || 'form'; // 'form' | 'compact' | 'inline' | 'status'
    var options = (config.options || []).map(normalizeDropdownOption);
    var value = config.value !== undefined ? config.value : (options[0] ? options[0].value : '');
    var ariaLabel = config.ariaLabel || 'Select option';
    var triggerId = config.triggerId || '';
    var onChange = typeof config.onChange === 'function' ? config.onChange : function () {};

    var rootEl = document.createElement('div');
    rootEl.className = 'pdd-wrap pdd-variant-' + variant;

    var triggerEl = document.createElement('button');
    triggerEl.type = 'button';
    if (triggerId) triggerEl.id = triggerId;
    triggerEl.className = 'pdd-trigger';
    triggerEl.setAttribute('aria-haspopup', 'listbox');
    triggerEl.setAttribute('aria-expanded', 'false');
    triggerEl.setAttribute('aria-label', ariaLabel);

    var valueWrapEl = document.createElement('span');
    valueWrapEl.className = 'pdd-trigger-content';

    var dotEl = document.createElement('span');
    dotEl.className = 'pdd-dot';
    dotEl.setAttribute('aria-hidden', 'true');

    var labelEl = document.createElement('span');
    labelEl.className = 'pdd-trigger-label';

    valueWrapEl.appendChild(dotEl);
    valueWrapEl.appendChild(labelEl);

    var chevronWrap = document.createElement('span');
    chevronWrap.className = 'pdd-chevron-wrap';
    chevronWrap.innerHTML = createChevronSvg();

    triggerEl.appendChild(valueWrapEl);
    triggerEl.appendChild(chevronWrap);
    rootEl.appendChild(triggerEl);

    function findSelectedOption() {
      for (var i = 0; i < options.length; i++) {
        if (options[i].value === value) return options[i];
      }
      return options[0] || { value: '', label: '', dotClass: '', optionClass: '' };
    }

    function updateTriggerVisual() {
      var selected = findSelectedOption();
      labelEl.textContent = selected.label;
      if (selected.dotClass) {
        dotEl.className = 'pdd-dot ' + selected.dotClass;
        dotEl.hidden = false;
      } else {
        dotEl.hidden = true;
      }

      if (variant === 'status') {
        triggerEl.classList.remove('status-done', 'status-not-done', 'status-na');
        triggerEl.classList.add(defaultStatusClass(selected.value));
      }
    }

    function setValue(nextVal, notify) {
      value = nextVal;
      updateTriggerVisual();
      if (notify) {
        onChange(value);
      }
    }

    function setOptions(nextOptions, nextVal) {
      options = (nextOptions || []).map(normalizeDropdownOption);
      if (nextVal !== undefined) {
        value = nextVal;
      } else {
        var exists = options.some(function (o) { return o.value === value; });
        if (!exists && options[0]) {
          value = options[0].value;
        }
      }
      updateTriggerVisual();
    }

    function openMenu() {
      var wasOpenForThis = activeMenuPortal && activeMenuPortal.triggerEl === triggerEl;
      closeActiveDropdownMenu(false);
      if (wasOpenForThis) return;

      var menuEl = document.createElement('div');
      menuEl.className = 'pdd-menu pdd-menu-' + variant;
      menuEl.setAttribute('role', 'listbox');
      menuEl.setAttribute('aria-label', ariaLabel);

      var focusedIndex = 0;
      var optionBtns = [];

      options.forEach(function (opt, idx) {
        var isSelected = opt.value === value;
        if (isSelected) focusedIndex = idx;

        var optBtn = document.createElement('button');
        optBtn.type = 'button';
        optBtn.className = 'pdd-option' + (isSelected ? ' is-selected' : '') + (opt.optionClass ? ' ' + opt.optionClass : '');
        optBtn.setAttribute('role', 'option');
        optBtn.setAttribute('aria-selected', isSelected ? 'true' : 'false');

        var leftSpan = document.createElement('span');
        leftSpan.className = 'pdd-option-main';
        if (opt.dotClass) {
          var oDot = document.createElement('span');
          oDot.className = 'pdd-dot ' + opt.dotClass;
          oDot.setAttribute('aria-hidden', 'true');
          leftSpan.appendChild(oDot);
        }
        var oText = document.createElement('span');
        oText.className = 'pdd-option-label';
        oText.textContent = opt.label;
        leftSpan.appendChild(oText);

        optBtn.appendChild(leftSpan);
        if (isSelected) {
          var chkWrap = document.createElement('span');
          chkWrap.className = 'pdd-check-wrap';
          chkWrap.innerHTML = createCheckSvg();
          optBtn.appendChild(chkWrap);
        }

        optBtn.addEventListener('click', function () {
          closeActiveDropdownMenu(true);
          if (opt.value !== value) {
            setValue(opt.value, true);
          }
        });

        optBtn.addEventListener('mouseenter', function () {
          focusedIndex = idx;
          optionBtns.forEach(function (b, bIdx) {
            b.classList.toggle('is-highlighted', bIdx === idx);
          });
        });

        optionBtns.push(optBtn);
        menuEl.appendChild(optBtn);
      });

      document.body.appendChild(menuEl);

      var rect = triggerEl.getBoundingClientRect();
      var minWidth = variant === 'status' ? Math.max(rect.width, 132) : Math.max(rect.width, 200);
      menuEl.style.minWidth = minWidth + 'px';
      menuEl.style.maxWidth = Math.max(rect.width, 360) + 'px';

      var menuRect = menuEl.getBoundingClientRect();
      var winHeight = root.innerHeight || 800;
      var winWidth = root.innerWidth || 1280;
      var spaceBelow = winHeight - rect.bottom - 10;
      var spaceAbove = rect.top - 10;
      var openAbove = spaceBelow < menuRect.height && spaceAbove > spaceBelow;

      var topPos = openAbove
        ? Math.max(8, rect.top - menuRect.height - 6)
        : Math.min(winHeight - menuRect.height - 8, rect.bottom + 6);

      var leftPos = rect.left;
      if (leftPos + menuRect.width > winWidth - 10) {
        leftPos = Math.max(10, rect.right - menuRect.width);
      }

      menuEl.style.top = topPos + 'px';
      menuEl.style.left = leftPos + 'px';
      menuEl.classList.add(openAbove ? 'is-above' : 'is-below');

      triggerEl.classList.add('is-open');
      triggerEl.setAttribute('aria-expanded', 'true');

      if (optionBtns[focusedIndex]) {
        optionBtns[focusedIndex].classList.add('is-highlighted');
        if (optionBtns[focusedIndex].scrollIntoView) {
          optionBtns[focusedIndex].scrollIntoView({ block: 'nearest' });
        }
      }

      function highlightIndex(nextIdx) {
        if (optionBtns.length === 0) return;
        focusedIndex = (nextIdx + optionBtns.length) % optionBtns.length;
        optionBtns.forEach(function (b, bIdx) {
          b.classList.toggle('is-highlighted', bIdx === focusedIndex);
        });
        if (optionBtns[focusedIndex].scrollIntoView) {
          optionBtns[focusedIndex].scrollIntoView({ block: 'nearest' });
        }
      }

      var portalRecord = {
        triggerEl: triggerEl,
        menuEl: menuEl,
        onDocMouseDown: function (ev) {
          if (!menuEl.contains(ev.target) && !triggerEl.contains(ev.target)) {
            closeActiveDropdownMenu(false);
          }
        },
        onDocKeyDown: function (ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeActiveDropdownMenu(true);
          } else if (ev.key === 'Tab') {
            closeActiveDropdownMenu(false);
          } else if (ev.key === 'ArrowDown') {
            ev.preventDefault();
            highlightIndex(focusedIndex + 1);
          } else if (ev.key === 'ArrowUp') {
            ev.preventDefault();
            highlightIndex(focusedIndex - 1);
          } else if (ev.key === 'Home') {
            ev.preventDefault();
            highlightIndex(0);
          } else if (ev.key === 'End') {
            ev.preventDefault();
            highlightIndex(optionBtns.length - 1);
          } else if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            if (optionBtns[focusedIndex]) {
              optionBtns[focusedIndex].click();
            }
          }
        },
        onViewportChange: function () {
          closeActiveDropdownMenu(false);
        },
        onScroll: function (ev) {
          if (ev.target && menuEl.contains(ev.target)) return;
          closeActiveDropdownMenu(false);
        }
      };

      activeMenuPortal = portalRecord;
      document.addEventListener('mousedown', portalRecord.onDocMouseDown, true);
      document.addEventListener('keydown', portalRecord.onDocKeyDown, true);
      if (typeof window !== 'undefined') {
        window.addEventListener('resize', portalRecord.onViewportChange);
        window.addEventListener('scroll', portalRecord.onScroll, true);
      }
    }

    triggerEl.addEventListener('click', function () {
      openMenu();
    });

    triggerEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        openMenu();
      }
    });

    updateTriggerVisual();

    return {
      el: rootEl,
      getValue: function () { return value; },
      setValue: function (v) { setValue(v, false); },
      setOptions: setOptions
    };
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Utils = {
    showToast: showToast,
    copyToClipboard: copyToClipboard,
    formatNumber: formatNumber,
    countWordsAndChars: countWordsAndChars,
    createCheckSvg: createCheckSvg,
    createPremiumDropdown: createPremiumDropdown,
    closeActiveDropdownMenu: closeActiveDropdownMenu
  };
})(typeof window !== 'undefined' ? window : globalThis);
