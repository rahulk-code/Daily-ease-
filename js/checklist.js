(function (root) {
  'use strict';

  var STORAGE_KEY = 'dailyWorkToolkit.weeklyChecklist.v2';
  var DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var STATUSES = ['Not Done', 'Done', 'N/A'];

  var DEFAULT_CATEGORIES = [
    'Email Marketing',
    'Campaigns',
    'Reporting',
    'Quality Check',
    'Operations',
    'Other'
  ];

  var DEFAULT_QC_CATEGORIES = [
    'Pre-Send Checks',
    'Technical',
    'Deliverability',
    'Content & Links',
    'Compliance',
    'Other'
  ];

  var PRIORITIES = ['High', 'Medium', 'Low'];
  var TASK_FREQUENCIES = ['Daily', 'Weekly', 'Mon/Wed/Fri', 'Tue/Thu', 'Before sending', 'As Needed'];
  var QC_FREQUENCIES = ['Before sending', 'Daily', 'Weekly', 'Mon/Wed/Fri', 'Tue/Thu', 'As Needed'];

  var SAMPLE_TASKS = [
    { name: 'Check email campaigns', category: 'Email Marketing', priority: 'High', frequency: 'Daily' },
    { name: 'Myrefinance', category: 'Campaigns', priority: 'Medium', frequency: 'Daily' },
    { name: 'Quotescredit-VF', category: 'Campaigns', priority: 'Medium', frequency: 'Daily' },
    { name: 'COMCAST-PLAN', category: 'Campaigns', priority: 'Medium', frequency: 'Daily' },
    { name: 'AOL-netcore', category: 'Campaigns', priority: 'High', frequency: 'Daily' },
    { name: 'RESOLUTE-NETCORE', category: 'Campaigns', priority: 'High', frequency: 'Daily' },
    { name: 'RESOLUTE-YAHOO', category: 'Campaigns', priority: 'High', frequency: 'Daily' }
  ];

  var SAMPLE_QUALITY_CHECKS = [
    { name: 'Send test email and verify receipt', category: 'Pre-Send Checks', priority: 'High', frequency: 'Before sending' },
    { name: 'Verify domain authentication (SPF, DKIM and DMARC)', category: 'Technical', priority: 'High', frequency: 'Before sending' },
    { name: 'Check sender name, subject line and email content', category: 'Pre-Send Checks', priority: 'High', frequency: 'Before sending' },
    { name: 'Confirm campaign links and final send settings', category: 'Pre-Send Checks', priority: 'High', frequency: 'Before sending' }
  ];

  function createEmptyStatuses() {
    return {
      Mon: 'Not Done',
      Tue: 'Not Done',
      Wed: 'Not Done',
      Thu: 'Not Done',
      Fri: 'Not Done',
      Sat: 'Not Done'
    };
  }

  /**
   * Returns YYYY-MM-DD of the Monday of the week containing `date` (local time).
   * Handles month and year transitions cleanly.
   */
  function getWeekIdentifier(date) {
    var d = date instanceof Date ? new Date(date.getTime()) : new Date();
    var day = d.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    var diffToMonday = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diffToMonday);
    var year = d.getFullYear();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var dayOfMonth = String(d.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + dayOfMonth;
  }

  function formatWeekLabel(weekId) {
    if (!weekId) return 'Current Week';
    var parts = weekId.split('-');
    if (parts.length !== 3) return 'Week of ' + weekId;
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return 'Week of ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function computeTaskWeeklyPercent(task) {
    var statuses = (task && task.statuses) || {};
    var done = 0;
    var applicable = 0;
    for (var i = 0; i < DAYS.length; i++) {
      var st = statuses[DAYS[i]] || 'Not Done';
      if (st !== 'N/A') {
        applicable++;
        if (st === 'Done') done++;
      }
    }
    if (applicable === 0) return 0;
    return Math.round((done / applicable) * 100);
  }

  function computeChecklistSummary(tasks) {
    var list = Array.isArray(tasks) ? tasks : [];
    var total = list.length;
    var completed = 0;
    var totalDone = 0;
    var totalApplicable = 0;

    for (var i = 0; i < total; i++) {
      var statuses = list[i].statuses || {};
      var taskDone = 0;
      var taskApplicable = 0;
      for (var j = 0; j < DAYS.length; j++) {
        var st = statuses[DAYS[j]] || 'Not Done';
        if (st !== 'N/A') {
          taskApplicable++;
          totalApplicable++;
          if (st === 'Done') {
            taskDone++;
            totalDone++;
          }
        }
      }
      if (taskApplicable > 0 && taskDone === taskApplicable) {
        completed++;
      }
    }

    var pending = total - completed;
    var overallPercent = totalApplicable === 0 ? 0 : Math.round((totalDone / totalApplicable) * 100);

    return {
      total: total,
      completed: completed,
      pending: pending,
      overallPercent: overallPercent
    };
  }

  function resetItemsStatuses(items) {
    return (items || []).map(function (item) {
      return Object.assign({}, item, {
        statuses: createEmptyStatuses()
      });
    });
  }

  function checkAndResetWeek(state, currentDate) {
    var currentWeekId = getWeekIdentifier(currentDate || new Date());
    if (state.weekId === currentWeekId) {
      return { state: state, didReset: false };
    }
    return {
      state: Object.assign({}, state, {
        weekId: currentWeekId,
        tasks: resetItemsStatuses(state.tasks),
        qualityChecks: resetItemsStatuses(state.qualityChecks)
      }),
      didReset: true
    };
  }

  function createTask(name, category, priority, frequency) {
    return {
      id: 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: String(name || '').trim(),
      category: category || 'Other',
      priority: PRIORITIES.indexOf(priority) !== -1 ? priority : 'Medium',
      frequency: frequency || 'Daily',
      statuses: createEmptyStatuses(),
      createdAt: Date.now()
    };
  }

  function normalizeItemList(rawList, fallbackPriority, fallbackFrequency) {
    return rawList.map(function (t) {
      var statuses = createEmptyStatuses();
      if (t && t.statuses) {
        DAYS.forEach(function (d) {
          if (STATUSES.indexOf(t.statuses[d]) !== -1) {
            statuses[d] = t.statuses[d];
          }
        });
      }
      return {
        id: (t && t.id) || ('task_' + Math.random().toString(36).slice(2, 9)),
        name: String((t && (t.name || t.text)) || '').trim(),
        category: (t && t.category) || 'Other',
        priority: t && PRIORITIES.indexOf(t.priority) !== -1 ? t.priority : fallbackPriority,
        frequency: (t && t.frequency) || fallbackFrequency,
        statuses: statuses,
        createdAt: (t && t.createdAt) || Date.now()
      };
    });
  }

  function buildDefaultState(currentWeekId) {
    return {
      weekId: currentWeekId,
      categories: DEFAULT_CATEGORIES.slice(),
      qcCategories: DEFAULT_QC_CATEGORIES.slice(),
      tasks: SAMPLE_TASKS.map(function (t) {
        return createTask(t.name, t.category, t.priority, t.frequency);
      }),
      qualityChecks: SAMPLE_QUALITY_CHECKS.map(function (q) {
        return createTask(q.name, q.category, q.priority, q.frequency);
      })
    };
  }

  function loadState(currentDate) {
    var currentWeekId = getWeekIdentifier(currentDate || new Date());
    var defaultState = buildDefaultState(currentWeekId);

    try {
      if (typeof localStorage === 'undefined') return defaultState;
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        saveState(defaultState);
        return defaultState;
      }
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.tasks)) {
        saveState(defaultState);
        return defaultState;
      }

      var categories = Array.isArray(parsed.categories) && parsed.categories.length > 0
        ? parsed.categories
        : DEFAULT_CATEGORIES.slice();

      var qcCategories = Array.isArray(parsed.qcCategories) && parsed.qcCategories.length > 0
        ? parsed.qcCategories
        : DEFAULT_QC_CATEGORIES.slice();

      var hasQualityChecks = Array.isArray(parsed.qualityChecks);
      var qualityChecks = hasQualityChecks
        ? normalizeItemList(parsed.qualityChecks, 'High', 'Before sending')
        : defaultState.qualityChecks;

      var state = {
        weekId: parsed.weekId || currentWeekId,
        categories: categories,
        qcCategories: qcCategories,
        tasks: normalizeItemList(parsed.tasks, 'Medium', 'Daily'),
        qualityChecks: qualityChecks
      };

      var checked = checkAndResetWeek(state, currentDate || new Date());
      if (checked.didReset || !hasQualityChecks) {
        saveState(checked.state);
      }
      return checked.state;
    } catch (e) {
      return defaultState;
    }
  }

  function saveState(state) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      }
    } catch (e) {
      // Ignore storage quota or private mode restrictions
    }
  }

  function statusClass(status) {
    if (status === 'Done') return 'status-done';
    if (status === 'N/A') return 'status-na';
    return 'status-not-done';
  }

  function priorityClass(priority) {
    if (priority === 'High') return 'priority-high';
    if (priority === 'Low') return 'priority-low';
    return 'priority-medium';
  }

  function getCategoryDotClass(category) {
    var map = {
      'Email Marketing': 'dot-indigo',
      'Campaigns': 'dot-blue',
      'Reporting': 'dot-teal',
      'Quality Check': 'dot-amber',
      'Operations': 'dot-slate',
      'Pre-Send Checks': 'dot-indigo',
      'Technical': 'dot-rose',
      'Deliverability': 'dot-teal',
      'Content & Links': 'dot-blue',
      'Compliance': 'dot-amber',
      'Other': 'dot-slate'
    };
    return map[category] || 'dot-indigo';
  }

  function getPriorityDotClass(priority) {
    if (priority === 'High') return 'dot-rose';
    if (priority === 'Low') return 'dot-emerald';
    return 'dot-amber';
  }

  function getStatusDotClass(status) {
    if (status === 'Done') return 'dot-emerald';
    if (status === 'N/A') return 'dot-sky';
    return 'dot-slate';
  }

  function getFrequencyDotClass(freq) {
    if (freq === 'Before sending') return 'dot-amber';
    if (freq === 'Daily') return 'dot-indigo';
    if (freq === 'Weekly') return 'dot-teal';
    return 'dot-slate';
  }

  /**
   * Singleton portal menu controller for premium custom dropdowns.
   * Renders menu onto document.body using fixed coordinates so table overflow never clips it.
   */
  var activeMenuPortal = null;

  function closeActiveMenu(returnFocus) {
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
    document.removeEventListener('mousedown', portal.onDocMouseDown, true);
    document.removeEventListener('keydown', portal.onDocKeyDown, true);
    window.removeEventListener('resize', portal.onViewportChange);
    window.removeEventListener('scroll', portal.onScroll, true);
  }

  function createCheckmarkSvg() {
    return '<svg class="pdd-check" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  }

  function createChevronSvg() {
    return '<svg class="pdd-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"></polyline></svg>';
  }

  function normalizeOption(opt) {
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

  function createPremiumDropdown(config) {
    var variant = config.variant || 'form'; // 'form' | 'inline' | 'status'
    var options = (config.options || []).map(normalizeOption);
    var value = config.value !== undefined ? config.value : (options[0] ? options[0].value : '');
    var ariaLabel = config.ariaLabel || 'Select option';
    var onChange = typeof config.onChange === 'function' ? config.onChange : function () {};

    var rootEl = document.createElement('div');
    rootEl.className = 'pdd-wrap pdd-variant-' + variant;

    var triggerEl = document.createElement('button');
    triggerEl.type = 'button';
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
        triggerEl.classList.add(statusClass(selected.value));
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
      options = (nextOptions || []).map(normalizeOption);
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
      closeActiveMenu(false);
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
          chkWrap.innerHTML = createCheckmarkSvg();
          optBtn.appendChild(chkWrap);
        }

        optBtn.addEventListener('click', function () {
          closeActiveMenu(true);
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

      // Position menu relative to trigger
      var rect = triggerEl.getBoundingClientRect();
      var minWidth = variant === 'status' ? Math.max(rect.width, 132) : Math.max(rect.width, 180);
      menuEl.style.minWidth = minWidth + 'px';

      var menuRect = menuEl.getBoundingClientRect();
      var spaceBelow = window.innerHeight - rect.bottom - 10;
      var spaceAbove = rect.top - 10;
      var openAbove = spaceBelow < menuRect.height && spaceAbove > spaceBelow;

      var topPos = openAbove
        ? Math.max(8, rect.top - menuRect.height - 6)
        : Math.min(window.innerHeight - menuRect.height - 8, rect.bottom + 6);

      var leftPos = rect.left;
      if (leftPos + menuRect.width > window.innerWidth - 10) {
        leftPos = Math.max(10, rect.right - menuRect.width);
      }

      menuEl.style.top = topPos + 'px';
      menuEl.style.left = leftPos + 'px';
      menuEl.classList.add(openAbove ? 'is-above' : 'is-below');

      triggerEl.classList.add('is-open');
      triggerEl.setAttribute('aria-expanded', 'true');

      if (optionBtns[focusedIndex]) {
        optionBtns[focusedIndex].classList.add('is-highlighted');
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
            closeActiveMenu(false);
          }
        },
        onDocKeyDown: function (ev) {
          if (ev.key === 'Escape') {
            ev.preventDefault();
            closeActiveMenu(true);
          } else if (ev.key === 'Tab') {
            closeActiveMenu(false);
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
          closeActiveMenu(false);
        },
        onScroll: function (ev) {
          if (ev.target && menuEl.contains(ev.target)) return;
          closeActiveMenu(false);
        }
      };

      activeMenuPortal = portalRecord;
      document.addEventListener('mousedown', portalRecord.onDocMouseDown, true);
      document.addEventListener('keydown', portalRecord.onDocKeyDown, true);
      window.addEventListener('resize', portalRecord.onViewportChange);
      window.addEventListener('scroll', portalRecord.onScroll, true);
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

  function mapCategoryOptions(categories) {
    return categories.map(function (c) {
      return { value: c, label: c, dotClass: getCategoryDotClass(c) };
    });
  }

  function mapPriorityOptions() {
    return PRIORITIES.map(function (p) {
      return { value: p, label: p, dotClass: getPriorityDotClass(p) };
    });
  }

  function mapFrequencyOptions(frequencies) {
    return frequencies.map(function (f) {
      return { value: f, label: f, dotClass: getFrequencyDotClass(f) };
    });
  }

  function mapStatusOptions() {
    return STATUSES.map(function (st) {
      return { value: st, label: st, dotClass: getStatusDotClass(st) };
    });
  }

  function getDefaultEodDay(date) {
    var d = date instanceof Date ? date : new Date();
    var idx = d.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    if (idx === 0) return 'Sat';
    return DAYS[idx - 1] || 'Mon';
  }

  function formatSectionEodLines(title, items, day) {
    var list = Array.isArray(items) ? items : [];
    var doneItems = [];
    var pendingItems = [];
    var naItems = [];

    list.forEach(function (item) {
      var st = (item.statuses && item.statuses[day]) || 'Not Done';
      if (st === 'Done') doneItems.push(item);
      else if (st === 'N/A') naItems.push(item);
      else pendingItems.push(item);
    });

    var applicable = doneItems.length + pendingItems.length;
    var pct = applicable === 0 ? 0 : Math.round((doneItems.length / applicable) * 100);
    var lines = [];
    lines.push(title + ' (' + doneItems.length + '/' + applicable + ' done · ' + pct + '%)');

    if (doneItems.length > 0) {
      lines.push('  Completed:');
      doneItems.forEach(function (it) {
        lines.push('    [x] ' + it.name + ' (' + it.category + ' · ' + it.priority + ')');
      });
    }
    if (pendingItems.length > 0) {
      lines.push('  Pending:');
      pendingItems.forEach(function (it) {
        lines.push('    [ ] ' + it.name + ' (' + it.category + ' · ' + it.priority + ')');
      });
    }
    if (naItems.length > 0) {
      lines.push('  N/A: ' + naItems.map(function (it) { return it.name; }).join(', '));
    }
    if (list.length === 0) {
      lines.push('  No items tracked.');
    }
    return lines;
  }

  function generateEodSummaryText(state, day, date) {
    var targetDay = DAYS.indexOf(day) !== -1 ? day : getDefaultEodDay(date);
    var d = date instanceof Date ? date : new Date();
    var dateLabel = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    var taskSummary = computeChecklistSummary(state.tasks);
    var qcSummary = computeChecklistSummary(state.qualityChecks);

    var lines = [];
    lines.push('EOD Operations Summary — ' + targetDay + ' (' + formatWeekLabel(state.weekId) + ')');
    lines.push('Generated: ' + dateLabel);
    lines.push('Weekly Progress: Tasks ' + taskSummary.overallPercent + '% | Quality Checks ' + qcSummary.overallPercent + '%');
    lines.push('');
    lines = lines.concat(formatSectionEodLines('Campaign & Daily Tasks', state.tasks, targetDay));
    lines.push('');
    lines = lines.concat(formatSectionEodLines('Quality Checks', state.qualityChecks, targetDay));
    return lines.join('\n');
  }

  function csvEscape(val) {
    var str = String(val === null || val === undefined ? '' : val);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function generateChecklistCsv(state) {
    var headers = ['Section', '#', 'Task / Quality Check', 'Category', 'Priority', 'Frequency', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Weekly %'];
    var rows = [headers.map(csvEscape).join(',')];

    function appendSection(label, items) {
      (items || []).forEach(function (item, idx) {
        var row = [
          label,
          idx + 1,
          item.name,
          item.category,
          item.priority,
          item.frequency,
          (item.statuses && item.statuses.Mon) || 'Not Done',
          (item.statuses && item.statuses.Tue) || 'Not Done',
          (item.statuses && item.statuses.Wed) || 'Not Done',
          (item.statuses && item.statuses.Thu) || 'Not Done',
          (item.statuses && item.statuses.Fri) || 'Not Done',
          (item.statuses && item.statuses.Sat) || 'Not Done',
          computeTaskWeeklyPercent(item) + '%'
        ];
        rows.push(row.map(csvEscape).join(','));
      });
    }

    appendSection('Weekly Task', state.tasks);
    appendSection('Quality Check', state.qualityChecks);

    var taskSummary = computeChecklistSummary(state.tasks);
    var qcSummary = computeChecklistSummary(state.qualityChecks);
    rows.push('');
    rows.push(['Summary', '', 'Weekly Tasks Overall', '', '', '', '', '', '', '', '', '', taskSummary.overallPercent + '%'].map(csvEscape).join(','));
    rows.push(['Summary', '', 'Quality Checks Overall', '', '', '', '', '', '', '', '', '', qcSummary.overallPercent + '%'].map(csvEscape).join(','));

    return '\uFEFF' + rows.join('\r\n');
  }

  function triggerCsvDownload(csvContent, filename) {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') return false;
    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    return true;
  }

  function initTaskChecklist() {
    if (typeof document === 'undefined') return;

    var formEl = document.getElementById('task-add-form');
    var inputEl = document.getElementById('task-input');
    var inputLabelEl = document.getElementById('task-input-label');
    var submitBtnTextEl = document.getElementById('task-submit-btn-text');

    var catMount = document.getElementById('task-category-dropdown');
    var priMount = document.getElementById('task-priority-dropdown');
    var freqMount = document.getElementById('task-frequency-dropdown');

    var addCategoryBtn = document.getElementById('task-add-category-btn');
    var customCatBar = document.getElementById('custom-category-bar');
    var customCatInput = document.getElementById('custom-category-input');
    var saveCustomCatBtn = document.getElementById('save-custom-category-btn');
    var cancelCustomCatBtn = document.getElementById('cancel-custom-category-btn');
    var qcShortcutBanner = document.getElementById('qc-shortcut-banner');
    var qcShortcutBtn = document.getElementById('qc-shortcut-btn');

    var viewButtons = document.querySelectorAll('[data-checklist-view]');
    var tasksCountPill = document.getElementById('checklist-count-tasks');
    var qcCountPill = document.getElementById('checklist-count-qc');

    var tbodyEl = document.getElementById('weekly-task-tbody');
    var tableWrapEl = document.getElementById('weekly-table-wrap');
    var tableItemHeader = document.getElementById('table-col-item-header');
    var emptyStateEl = document.getElementById('task-empty-state');
    var emptyTitleEl = document.getElementById('empty-state-title');
    var emptyDescEl = document.getElementById('empty-state-desc');
    var weekBadgeEl = document.getElementById('checklist-week-badge');

    var totalLabelEl = document.getElementById('task-total-label');
    var completedLabelEl = document.getElementById('task-completed-label');
    var pendingLabelEl = document.getElementById('task-pending-label');
    var totalEl = document.getElementById('task-total-count');
    var completedEl = document.getElementById('task-completed-count');
    var pendingEl = document.getElementById('task-pending-count');
    var percentEl = document.getElementById('task-progress-percent');
    var progressBarWrap = document.getElementById('task-progress-bar-wrap');
    var progressFill = document.getElementById('task-progress-fill');
    var navBadge = document.getElementById('nav-task-badge');

    var validationEl = document.getElementById('task-validation');
    var validationTextEl = document.getElementById('task-validation-text');

    var eodCopyBtn = document.getElementById('eod-copy-btn');
    var eodPreviewToggleBtn = document.getElementById('eod-preview-toggle-btn');
    var eodPreviewCard = document.getElementById('eod-preview-card');
    var eodDayPillsWrap = document.getElementById('eod-day-pills');
    var eodPreviewText = document.getElementById('eod-preview-text');
    var eodPreviewCopyBtn = document.getElementById('eod-preview-copy-btn');
    var exportCsvBtn = document.getElementById('export-csv-btn');

    if (!formEl || !tbodyEl || !catMount || !priMount || !freqMount) return;

    var state = loadState(new Date());
    var activeView = 'tasks'; // 'tasks' | 'qualityChecks'
    var editingTaskId = null;
    var selectedEodDay = getDefaultEodDay(new Date());

    var categoryDropdown = createPremiumDropdown({
      variant: 'form',
      ariaLabel: 'Select category',
      options: mapCategoryOptions(state.categories),
      value: state.categories[0] || 'Other',
      onChange: function (val) {
        if (qcShortcutBanner) {
          qcShortcutBanner.hidden = isQcView() || val !== 'Quality Check';
        }
      }
    });
    catMount.appendChild(categoryDropdown.el);

    var priorityDropdown = createPremiumDropdown({
      variant: 'form',
      ariaLabel: 'Select priority',
      options: mapPriorityOptions(),
      value: 'Medium'
    });
    priMount.appendChild(priorityDropdown.el);

    var frequencyDropdown = createPremiumDropdown({
      variant: 'form',
      ariaLabel: 'Select frequency',
      options: mapFrequencyOptions(TASK_FREQUENCIES),
      value: 'Daily'
    });
    freqMount.appendChild(frequencyDropdown.el);

    function isQcView() {
      return activeView === 'qualityChecks';
    }

    function getActiveList() {
      return isQcView() ? state.qualityChecks : state.tasks;
    }

    function setActiveList(nextList) {
      if (isQcView()) {
        state.qualityChecks = nextList;
      } else {
        state.tasks = nextList;
      }
    }

    function getActiveCategories() {
      return isQcView() ? state.qcCategories : state.categories;
    }

    function getActiveFrequencies() {
      return isQcView() ? QC_FREQUENCIES : TASK_FREQUENCIES;
    }

    function showError(msg) {
      if (!validationEl || !validationTextEl) return;
      validationTextEl.textContent = msg;
      validationEl.hidden = false;
    }

    function clearError() {
      if (validationEl) validationEl.hidden = true;
    }

    function syncFormControlsForView() {
      var cats = getActiveCategories();
      var freqs = getActiveFrequencies();
      categoryDropdown.setOptions(mapCategoryOptions(cats), cats[0] || 'Other');
      if (qcShortcutBanner) qcShortcutBanner.hidden = true;

      if (isQcView()) {
        priorityDropdown.setValue('High');
        frequencyDropdown.setOptions(mapFrequencyOptions(freqs), 'Before sending');
        if (inputLabelEl) inputLabelEl.textContent = 'Quality Check Name';
        if (inputEl) inputEl.placeholder = 'e.g. Send test email and verify receipt';
        if (submitBtnTextEl) submitBtnTextEl.textContent = 'Add Check';
        if (tableItemHeader) tableItemHeader.textContent = 'Quality Check';
        if (totalLabelEl) totalLabelEl.textContent = 'Total Checks';
        if (completedLabelEl) completedLabelEl.textContent = 'Completed Checks';
        if (pendingLabelEl) pendingLabelEl.textContent = 'Pending Checks';
        if (emptyTitleEl) emptyTitleEl.textContent = 'No quality checks yet';
        if (emptyDescEl) emptyDescEl.textContent = 'Add your pre-send or technical check above to start tracking weekly verification.';
      } else {
        priorityDropdown.setValue('Medium');
        frequencyDropdown.setOptions(mapFrequencyOptions(freqs), 'Daily');
        if (inputLabelEl) inputLabelEl.textContent = 'Task Name';
        if (inputEl) inputEl.placeholder = 'e.g. Check email campaigns';
        if (submitBtnTextEl) submitBtnTextEl.textContent = 'Add Task';
        if (tableItemHeader) tableItemHeader.textContent = 'Task';
        if (totalLabelEl) totalLabelEl.textContent = 'Total Tasks';
        if (completedLabelEl) completedLabelEl.textContent = 'Completed Tasks';
        if (pendingLabelEl) pendingLabelEl.textContent = 'Pending Tasks';
        if (emptyTitleEl) emptyTitleEl.textContent = 'No tasks yet';
        if (emptyDescEl) emptyDescEl.textContent = 'Add your first campaign or operational task above to start tracking your weekly progress.';
      }
    }

    function renderEodPreview() {
      if (eodDayPillsWrap) {
        var dayBtns = eodDayPillsWrap.querySelectorAll('[data-eod-day]');
        dayBtns.forEach(function (btn) {
          var d = btn.getAttribute('data-eod-day');
          btn.classList.toggle('active', d === selectedEodDay);
          btn.classList.toggle('is-today', d === getDefaultEodDay(new Date()));
        });
      }
      if (eodPreviewText) {
        eodPreviewText.value = generateEodSummaryText(state, selectedEodDay, new Date());
      }
    }

    function highlightTodayHeader() {
      var todayCol = getDefaultEodDay(new Date());
      var ths = document.querySelectorAll('.weekly-table th[data-day-col]');
      ths.forEach(function (th) {
        th.classList.toggle('is-today-col', th.getAttribute('data-day-col') === todayCol);
      });
    }

    function render() {
      closeActiveMenu(false);
      var todayCol = getDefaultEodDay(new Date());
      highlightTodayHeader();

      if (weekBadgeEl) {
        weekBadgeEl.textContent = formatWeekLabel(state.weekId);
      }

      if (tasksCountPill) tasksCountPill.textContent = String(state.tasks.length);
      if (qcCountPill) qcCountPill.textContent = String(state.qualityChecks.length);

      var activeItems = getActiveList();
      var summary = computeChecklistSummary(activeItems);
      totalEl.textContent = String(summary.total);
      completedEl.textContent = String(summary.completed);
      pendingEl.textContent = String(summary.pending);
      percentEl.textContent = summary.overallPercent + '%';
      progressFill.style.width = summary.overallPercent + '%';
      progressBarWrap.setAttribute('aria-valuenow', String(summary.overallPercent));

      if (navBadge) {
        var totalPending = computeChecklistSummary(state.tasks).pending + computeChecklistSummary(state.qualityChecks).pending;
        navBadge.textContent = String(totalPending);
        navBadge.hidden = totalPending === 0;
      }

      var hasItems = activeItems.length > 0;
      if (tableWrapEl) tableWrapEl.hidden = !hasItems;
      if (emptyStateEl) emptyStateEl.hidden = hasItems;

      tbodyEl.innerHTML = '';

      var activeCats = getActiveCategories();
      var activeFreqs = getActiveFrequencies();

      activeItems.forEach(function (task, rowIndex) {
        var tr = document.createElement('tr');
        tr.className = 'weekly-row';
        tr.setAttribute('data-task-id', task.id);

        var tdNum = document.createElement('td');
        tdNum.className = 'col-num-cell mono-num';
        tdNum.textContent = String(rowIndex + 1);
        tr.appendChild(tdNum);

        if (editingTaskId === task.id) {
          var tdName = document.createElement('td');
          var nameInput = document.createElement('input');
          nameInput.type = 'text';
          nameInput.className = 'input-control input-sm edit-task-name';
          nameInput.value = task.name;
          nameInput.maxLength = 200;
          tdName.appendChild(nameInput);

          var tdCat = document.createElement('td');
          var editCatDD = createPremiumDropdown({
            variant: 'inline',
            ariaLabel: 'Edit category',
            options: mapCategoryOptions(activeCats),
            value: task.category
          });
          tdCat.appendChild(editCatDD.el);

          var tdPri = document.createElement('td');
          var editPriDD = createPremiumDropdown({
            variant: 'inline',
            ariaLabel: 'Edit priority',
            options: mapPriorityOptions(),
            value: task.priority
          });
          tdPri.appendChild(editPriDD.el);

          var tdFreq = document.createElement('td');
          var editFreqDD = createPremiumDropdown({
            variant: 'inline',
            ariaLabel: 'Edit frequency',
            options: mapFrequencyOptions(activeFreqs),
            value: task.frequency
          });
          tdFreq.appendChild(editFreqDD.el);

          tr.appendChild(tdName);
          tr.appendChild(tdCat);
          tr.appendChild(tdPri);
          tr.appendChild(tdFreq);

          DAYS.forEach(function (day) {
            var tdDay = document.createElement('td');
            tdDay.className = 'col-day-cell' + (day === todayCol ? ' is-today-col' : '');
            var span = document.createElement('span');
            span.className = 'status-pill-readonly ' + statusClass(task.statuses[day]);
            span.textContent = task.statuses[day];
            tdDay.appendChild(span);
            tr.appendChild(tdDay);
          });

          var tdPct = document.createElement('td');
          tdPct.className = 'col-pct-cell mono-num';
          tdPct.textContent = computeTaskWeeklyPercent(task) + '%';
          tr.appendChild(tdPct);

          var tdAct = document.createElement('td');
          tdAct.className = 'col-actions-cell';
          var saveBtn = document.createElement('button');
          saveBtn.type = 'button';
          saveBtn.className = 'btn btn-primary btn-xs';
          saveBtn.textContent = 'Save';
          saveBtn.addEventListener('click', function () {
            var newName = nameInput.value.trim();
            if (!newName) {
              showError('Name cannot be empty.');
              nameInput.focus();
              return;
            }
            clearError();
            task.name = newName;
            task.category = editCatDD.getValue();
            task.priority = editPriDD.getValue();
            task.frequency = editFreqDD.getValue();
            editingTaskId = null;
            saveState(state);
            render();
            if (root.DailyToolkit && root.DailyToolkit.Utils) {
              root.DailyToolkit.Utils.showToast(isQcView() ? 'Quality check updated' : 'Task updated');
            }
          });

          var cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'btn btn-secondary btn-xs';
          cancelBtn.textContent = 'Cancel';
          cancelBtn.addEventListener('click', function () {
            editingTaskId = null;
            clearError();
            render();
          });

          tdAct.appendChild(saveBtn);
          tdAct.appendChild(cancelBtn);
          tr.appendChild(tdAct);
        } else {
          var tdTask = document.createElement('td');
          tdTask.className = 'col-task-cell';
          tdTask.textContent = task.name;
          tr.appendChild(tdTask);

          var tdCategory = document.createElement('td');
          var catBadge = document.createElement('span');
          catBadge.className = 'category-badge';
          var cDot = document.createElement('span');
          cDot.className = 'pdd-dot ' + getCategoryDotClass(task.category);
          cDot.setAttribute('aria-hidden', 'true');
          catBadge.appendChild(cDot);
          catBadge.appendChild(document.createTextNode(task.category));
          tdCategory.appendChild(catBadge);
          tr.appendChild(tdCategory);

          var tdPriority = document.createElement('td');
          var priBadge = document.createElement('span');
          priBadge.className = 'priority-badge ' + priorityClass(task.priority);
          priBadge.textContent = task.priority;
          tdPriority.appendChild(priBadge);
          tr.appendChild(tdPriority);

          var tdFrequency = document.createElement('td');
          tdFrequency.className = 'col-freq-cell';
          tdFrequency.textContent = task.frequency;
          tr.appendChild(tdFrequency);

          DAYS.forEach(function (day) {
            var tdDay = document.createElement('td');
            tdDay.className = 'col-day-cell' + (day === todayCol ? ' is-today-col' : '');
            var currentStatus = task.statuses[day] || 'Not Done';

            var statusDD = createPremiumDropdown({
              variant: 'status',
              ariaLabel: task.name + ' - ' + day + ' status',
              options: mapStatusOptions(),
              value: currentStatus,
              onChange: function (nextStatus) {
                task.statuses[day] = nextStatus;
                saveState(state);
                render();
              }
            });

            tdDay.appendChild(statusDD.el);
            tr.appendChild(tdDay);
          });

          var pct = computeTaskWeeklyPercent(task);
          var tdPct = document.createElement('td');
          tdPct.className = 'col-pct-cell mono-num';
          var pctBadge = document.createElement('span');
          pctBadge.className = 'weekly-pct-badge' + (pct === 100 ? ' is-complete' : '');
          pctBadge.textContent = pct + '%';
          tdPct.appendChild(pctBadge);
          tr.appendChild(tdPct);

          var tdActions = document.createElement('td');
          tdActions.className = 'col-actions-cell';

          var editBtn = document.createElement('button');
          editBtn.type = 'button';
          editBtn.className = 'icon-action-btn';
          editBtn.setAttribute('aria-label', 'Edit ' + task.name);
          editBtn.title = isQcView() ? 'Edit quality check' : 'Edit task';
          editBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
          editBtn.addEventListener('click', function () {
            editingTaskId = task.id;
            clearError();
            render();
          });

          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'icon-action-btn is-danger';
          delBtn.setAttribute('aria-label', 'Delete ' + task.name);
          delBtn.title = isQcView() ? 'Delete quality check' : 'Delete task';
          delBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6"></path><path d="M14 11v6"></path></svg>';
          delBtn.addEventListener('click', function () {
            setActiveList(getActiveList().filter(function (t) { return t.id !== task.id; }));
            if (editingTaskId === task.id) editingTaskId = null;
            saveState(state);
            render();
            if (root.DailyToolkit && root.DailyToolkit.Utils) {
              root.DailyToolkit.Utils.showToast(isQcView() ? 'Quality check deleted' : 'Task deleted');
            }
          });

          tdActions.appendChild(editBtn);
          tdActions.appendChild(delBtn);
          tr.appendChild(tdActions);
        }

        tbodyEl.appendChild(tr);
      });

      renderEodPreview();
    }

    function switchView(nextView) {
      var targetView = nextView === 'qualityChecks' ? 'qualityChecks' : 'tasks';
      if (targetView === activeView) return;
      activeView = targetView;
      editingTaskId = null;
      clearError();
      if (customCatBar) customCatBar.hidden = true;

      viewButtons.forEach(function (b) {
        var isMatch = b.getAttribute('data-checklist-view') === activeView;
        b.classList.toggle('active', isMatch);
        b.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });

      syncFormControlsForView();
      render();
    }

    viewButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchView(btn.getAttribute('data-checklist-view'));
      });
    });

    if (qcShortcutBtn) {
      qcShortcutBtn.addEventListener('click', function () {
        switchView('qualityChecks');
      });
    }

    formEl.addEventListener('submit', function (e) {
      e.preventDefault();
      var name = inputEl.value.trim();
      if (!name) {
        showError(isQcView() ? 'Please enter a quality check name before adding.' : 'Please enter a task name before adding.');
        inputEl.focus();
        return;
      }
      clearError();
      var newItem = createTask(
        name,
        categoryDropdown.getValue(),
        priorityDropdown.getValue(),
        frequencyDropdown.getValue()
      );
      getActiveList().push(newItem);
      saveState(state);
      inputEl.value = '';
      render();
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast(isQcView() ? 'Quality check added' : 'Task added to weekly checklist');
      }
    });

    if (addCategoryBtn && customCatBar) {
      addCategoryBtn.addEventListener('click', function () {
        customCatBar.hidden = false;
        if (customCatInput) {
          customCatInput.value = '';
          customCatInput.focus();
        }
      });
    }

    if (cancelCustomCatBtn && customCatBar) {
      cancelCustomCatBtn.addEventListener('click', function () {
        customCatBar.hidden = true;
      });
    }

    if (saveCustomCatBtn && customCatInput && customCatBar) {
      saveCustomCatBtn.addEventListener('click', function () {
        var catName = customCatInput.value.trim();
        if (!catName) {
          showError('Please enter a category name.');
          customCatInput.focus();
          return;
        }
        clearError();
        var catList = getActiveCategories();
        if (catList.indexOf(catName) === -1) {
          catList.push(catName);
          saveState(state);
        }
        categoryDropdown.setOptions(mapCategoryOptions(catList), catName);
        customCatBar.hidden = true;
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('Category "' + catName + '" added');
        }
      });
    }

    function copyCurrentEod() {
      var summary = generateEodSummaryText(state, selectedEodDay, new Date());
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.copyToClipboard(summary).then(function (ok) {
          if (ok) {
            root.DailyToolkit.Utils.showToast('EOD summary (' + selectedEodDay + ') copied');
          }
        });
      }
    }

    if (eodCopyBtn) {
      eodCopyBtn.addEventListener('click', copyCurrentEod);
    }

    if (eodPreviewCopyBtn) {
      eodPreviewCopyBtn.addEventListener('click', copyCurrentEod);
    }

    if (eodPreviewToggleBtn && eodPreviewCard) {
      eodPreviewToggleBtn.addEventListener('click', function () {
        var nextHidden = !eodPreviewCard.hidden;
        eodPreviewCard.hidden = nextHidden;
        eodPreviewToggleBtn.setAttribute('aria-expanded', nextHidden ? 'false' : 'true');
        eodPreviewToggleBtn.textContent = nextHidden ? 'Preview EOD' : 'Hide EOD Preview';
        if (!nextHidden) renderEodPreview();
      });
    }

    if (eodDayPillsWrap) {
      eodDayPillsWrap.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('[data-eod-day]') : null;
        if (!btn) return;
        selectedEodDay = btn.getAttribute('data-eod-day');
        renderEodPreview();
      });
    }

    if (exportCsvBtn) {
      exportCsvBtn.addEventListener('click', function () {
        var csv = generateChecklistCsv(state);
        var filename = 'daily-ease-weekly-report-' + state.weekId + '.csv';
        if (triggerCsvDownload(csv, filename)) {
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.showToast('CSV report exported (' + filename + ')');
          }
        }
      });
    }

    syncFormControlsForView();
    render();
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Checklist = {
    DAYS: DAYS,
    STATUSES: STATUSES,
    SAMPLE_TASKS: SAMPLE_TASKS,
    SAMPLE_QUALITY_CHECKS: SAMPLE_QUALITY_CHECKS,
    getWeekIdentifier: getWeekIdentifier,
    checkAndResetWeek: checkAndResetWeek,
    computeTaskWeeklyPercent: computeTaskWeeklyPercent,
    computeChecklistSummary: computeChecklistSummary,
    getDefaultEodDay: getDefaultEodDay,
    generateEodSummaryText: generateEodSummaryText,
    generateChecklistCsv: generateChecklistCsv,
    createTask: createTask,
    loadState: loadState,
    createPremiumDropdown: createPremiumDropdown,
    init: initTaskChecklist
  };
})(typeof window !== 'undefined' ? window : globalThis);
