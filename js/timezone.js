(function (root) {
  'use strict';

  var TIME_ZONES = [
    { id: 'Asia/Kolkata', label: 'IST — India Standard Time (Asia/Kolkata)', fallbackAbbr: 'IST' },
    { id: 'America/New_York', label: 'EST / EDT — US Eastern Time (America/New_York)', fallbackAbbr: 'ET' },
    { id: 'America/Chicago', label: 'CST / CDT — US Central Time (America/Chicago)', fallbackAbbr: 'CT' },
    { id: 'America/Los_Angeles', label: 'PST / PDT — US Pacific Time (America/Los_Angeles)', fallbackAbbr: 'PT' },
    { id: 'GMT', label: 'GMT — Greenwich Mean Time (GMT)', fallbackAbbr: 'GMT' },
    { id: 'UTC', label: 'UTC — Coordinated Universal Time (UTC)', fallbackAbbr: 'UTC' },
    { id: 'America/Denver', label: 'MST / MDT — US Mountain Time (America/Denver)', fallbackAbbr: 'MT' },
    { id: 'Europe/London', label: 'GMT / BST — UK Time (Europe/London)', fallbackAbbr: 'UK' },
    { id: 'Europe/Berlin', label: 'CET / CEST — Central European Time (Europe/Berlin)', fallbackAbbr: 'CET' },
    { id: 'Asia/Singapore', label: 'SGT — Singapore Time (Asia/Singapore)', fallbackAbbr: 'SGT' },
    { id: 'Asia/Tokyo', label: 'JST — Japan Standard Time (Asia/Tokyo)', fallbackAbbr: 'JST' },
    { id: 'Australia/Sydney', label: 'AEST / AEDT — Sydney Time (Australia/Sydney)', fallbackAbbr: 'AET' }
  ];

  function getPartsInZone(date, timeZone) {
    var formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    var parts = formatter.formatToParts(date);
    var map = {};
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].type !== 'literal') {
        map[parts[i].type] = Number(parts[i].value);
      }
    }
    return {
      year: map.year,
      month: map.month,
      day: map.day,
      hour: map.hour === 24 ? 0 : map.hour,
      minute: map.minute,
      second: map.second
    };
  }

  function getOffsetMinutes(date, timeZone) {
    var p = getPartsInZone(date, timeZone);
    var asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    var utcWholeSeconds = Math.floor(date.getTime() / 1000) * 1000;
    return Math.round((asUtc - utcWholeSeconds) / 60000);
  }

  function formatUtcOffset(offsetMinutes) {
    var sign = offsetMinutes >= 0 ? '+' : '-';
    var abs = Math.abs(offsetMinutes);
    var hrs = Math.floor(abs / 60);
    var mins = abs % 60;
    if (mins === 0) {
      return 'UTC' + sign + hrs;
    }
    return 'UTC' + sign + hrs + ':' + String(mins).padStart(2, '0');
  }

  function getZoneMeta(date, timeZone) {
    var offsetMinutes = getOffsetMinutes(date, timeZone);
    var p = getPartsInZone(date, timeZone);

    // Check DST dynamically by comparing January 1 vs July 1 offsets in the same year
    var jan = new Date(Date.UTC(p.year, 0, 1, 12, 0, 0));
    var jul = new Date(Date.UTC(p.year, 6, 1, 12, 0, 0));
    var janOffset = getOffsetMinutes(jan, timeZone);
    var julOffset = getOffsetMinutes(jul, timeZone);
    var observesDst = janOffset !== julOffset;
    var isDst = observesDst && offsetMinutes > Math.min(janOffset, julOffset);

    var shortFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timeZone,
      timeZoneName: 'short'
    });
    var shortParts = shortFormatter.formatToParts(date);
    var tzPart = '';
    for (var i = 0; i < shortParts.length; i++) {
      if (shortParts[i].type === 'timeZoneName') {
        tzPart = shortParts[i].value;
        break;
      }
    }

    var zoneEntry = TIME_ZONES.find(function (z) { return z.id === timeZone; });
    var abbr = tzPart;
    if (!abbr || (/^GMT[+-]/.test(abbr) && zoneEntry && zoneEntry.fallbackAbbr)) {
      abbr = zoneEntry.fallbackAbbr;
    }

    return {
      abbr: abbr,
      offsetMinutes: offsetMinutes,
      offsetLabel: formatUtcOffset(offsetMinutes),
      observesDst: observesDst,
      isDst: isDst
    };
  }

  /**
   * Converts wall-clock dateStr ("YYYY-MM-DD") and timeStr ("HH:mm") in sourceTz
   * to an exact Date instant and formats it for both sourceTz and targetTz.
   */
  function convertDateTime(dateStr, timeStr, sourceTz, targetTz) {
    if (!dateStr || !timeStr) {
      return { status: 'empty', message: 'Please select both a date and a time.' };
    }

    var dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
    var timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr);
    if (!dateMatch || !timeMatch) {
      return { status: 'error', message: 'Please enter a valid date and time.' };
    }

    var year = Number(dateMatch[1]);
    var month = Number(dateMatch[2]);
    var day = Number(dateMatch[3]);
    var hour = Number(timeMatch[1]);
    var minute = Number(timeMatch[2]);

    // Iteratively find the exact UTC instant matching the wall-clock time in sourceTz
    var utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0);
    var offset1 = getOffsetMinutes(new Date(utcGuess), sourceTz);
    var instantMs = utcGuess - offset1 * 60000;
    var offset2 = getOffsetMinutes(new Date(instantMs), sourceTz);
    if (offset2 !== offset1) {
      instantMs = utcGuess - offset2 * 60000;
    }

    var instant = new Date(instantMs);
    var verifySource = getPartsInZone(instant, sourceTz);
    var adjustedForDstGap =
      verifySource.year !== year ||
      verifySource.month !== month ||
      verifySource.day !== day ||
      verifySource.hour !== hour ||
      verifySource.minute !== minute;

    var sourceMeta = getZoneMeta(instant, sourceTz);
    var targetMeta = getZoneMeta(instant, targetTz);

    var targetTime12 = new Intl.DateTimeFormat('en-US', {
      timeZone: targetTz,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    }).format(instant);

    var targetTime24 = new Intl.DateTimeFormat('en-US', {
      timeZone: targetTz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).format(instant);

    var targetFullDate = new Intl.DateTimeFormat('en-US', {
      timeZone: targetTz,
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }).format(instant);

    var sourceFullDate = new Intl.DateTimeFormat('en-US', {
      timeZone: sourceTz,
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    }).format(instant);

    // Day difference comparing calendar days
    var targetParts = getPartsInZone(instant, targetTz);
    var sourceDayUtc = Date.UTC(verifySource.year, verifySource.month - 1, verifySource.day);
    var targetDayUtc = Date.UTC(targetParts.year, targetParts.month - 1, targetParts.day);
    var dayDiff = Math.round((targetDayUtc - sourceDayUtc) / 86400000);

    var dayDiffLabel = 'Same day';
    if (dayDiff === 1) dayDiffLabel = '+1 day (Next day)';
    else if (dayDiff === -1) dayDiffLabel = '-1 day (Previous day)';
    else if (dayDiff > 1) dayDiffLabel = '+' + dayDiff + ' days';
    else if (dayDiff < -1) dayDiffLabel = dayDiff + ' days';

    var diffMins = targetMeta.offsetMinutes - sourceMeta.offsetMinutes;
    var diffLabel = 'Same time offset';
    if (diffMins !== 0) {
      var sign = diffMins > 0 ? '+' : '-';
      var absMins = Math.abs(diffMins);
      var dH = Math.floor(absMins / 60);
      var dM = absMins % 60;
      diffLabel = dM === 0 ? sign + dH + 'h' : sign + dH + 'h ' + dM + 'm';
      diffLabel += ' vs source';
    }

    return {
      status: 'ok',
      instant: instant,
      adjustedForDstGap: adjustedForDstGap,
      source: {
        abbr: sourceMeta.abbr,
        offsetLabel: sourceMeta.offsetLabel,
        fullDate: sourceFullDate,
        isDst: sourceMeta.isDst
      },
      target: {
        abbr: targetMeta.abbr,
        offsetLabel: targetMeta.offsetLabel,
        time12: targetTime12,
        time24: targetTime24,
        fullDate: targetFullDate,
        isDst: targetMeta.isDst,
        observesDst: targetMeta.observesDst
      },
      dayDiff: dayDiff,
      dayDiffLabel: dayDiffLabel,
      hourDiffLabel: diffLabel
    };
  }

  function formatDateInputInZone(date, timeZone) {
    var p = getPartsInZone(date, timeZone);
    return {
      dateStr: String(p.year).padStart(4, '0') + '-' + String(p.month).padStart(2, '0') + '-' + String(p.day).padStart(2, '0'),
      timeStr: String(p.hour).padStart(2, '0') + ':' + String(p.minute).padStart(2, '0')
    };
  }

  var SEND_WINDOW_STORAGE_KEY = 'dailyWorkToolkit.sendWindowZones.v1';
  var DEFAULT_PINNED_ZONES = ['Asia/Kolkata', 'America/New_York', 'America/Chicago', 'America/Los_Angeles'];

  function classifySendWindow(hour24) {
    if (hour24 >= 9 && hour24 < 18) {
      return { label: 'Business Window', tone: 'business' };
    }
    if ((hour24 >= 7 && hour24 < 9) || (hour24 >= 18 && hour24 < 21)) {
      return { label: 'Shoulder Window', tone: 'shoulder' };
    }
    return { label: 'Off-Hours', tone: 'off' };
  }

  function getSendWindowStorageKey() {
    if (root.DailyToolkit && root.DailyToolkit.AuthClient && root.DailyToolkit.AuthClient.getUser()) {
      return root.DailyToolkit.AuthClient.getUserStorageKey(SEND_WINDOW_STORAGE_KEY);
    }
    return SEND_WINDOW_STORAGE_KEY;
  }

  function loadPinnedZones() {
    try {
      if (typeof localStorage === 'undefined') return DEFAULT_PINNED_ZONES.slice();
      var raw = localStorage.getItem(getSendWindowStorageKey());
      if (!raw) return DEFAULT_PINNED_ZONES.slice();
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_PINNED_ZONES.slice();
      var valid = parsed.filter(function (id) {
        return TIME_ZONES.some(function (z) { return z.id === id; });
      });
      return valid.length > 0 ? valid : DEFAULT_PINNED_ZONES.slice();
    } catch (e) {
      return DEFAULT_PINNED_ZONES.slice();
    }
  }

  function savePinnedZones(zones) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(getSendWindowStorageKey(), JSON.stringify(zones));
      }
      if (root.DailyToolkit && root.DailyToolkit.AuthClient && root.DailyToolkit.AuthClient.getUser()) {
        root.DailyToolkit.AuthClient.saveUserModule('sendWindowZones', zones, 'Send Window Zones').catch(function () {});
      }
    } catch (e) {
      // Ignore storage errors
    }
  }

  function buildSendWindowCardsData(instant, pinnedZoneIds, sourceTz) {
    if (!(instant instanceof Date) || Number.isNaN(instant.getTime())) return [];
    var sourceParts = getPartsInZone(instant, sourceTz || 'Asia/Kolkata');
    var sourceDayUtc = Date.UTC(sourceParts.year, sourceParts.month - 1, sourceParts.day);

    return (pinnedZoneIds || []).map(function (zoneId) {
      var entry = TIME_ZONES.find(function (z) { return z.id === zoneId; });
      var meta = getZoneMeta(instant, zoneId);
      var parts = getPartsInZone(instant, zoneId);
      var targetDayUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
      var dayDiff = Math.round((targetDayUtc - sourceDayUtc) / 86400000);

      var dayShiftText = 'Same day';
      if (dayDiff === 1) dayShiftText = '+1 day';
      else if (dayDiff === -1) dayShiftText = '-1 day';
      else if (dayDiff > 1) dayShiftText = '+' + dayDiff + ' days';
      else if (dayDiff < -1) dayShiftText = dayDiff + ' days';

      var time12 = new Intl.DateTimeFormat('en-US', {
        timeZone: zoneId,
        hour: '2-digit',
        minute: '2-digit',
        hour12: true
      }).format(instant);

      var time24 = new Intl.DateTimeFormat('en-US', {
        timeZone: zoneId,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23'
      }).format(instant);

      var shortDate = new Intl.DateTimeFormat('en-US', {
        timeZone: zoneId,
        weekday: 'short',
        month: 'short',
        day: 'numeric'
      }).format(instant);

      var win = classifySendWindow(parts.hour);
      var cleanLabel = entry ? entry.label.replace(/^[^—]+—\s*/, '') : zoneId;

      return {
        id: zoneId,
        label: cleanLabel,
        abbr: meta.abbr,
        offsetLabel: meta.offsetLabel,
        time12: time12,
        time24: time24,
        shortDate: shortDate,
        dayDiff: dayDiff,
        dayShiftText: dayShiftText,
        windowLabel: win.label,
        windowTone: win.tone
      };
    });
  }

  function getZoneDotClass(zoneId) {
    if (zoneId === 'Asia/Kolkata') return 'dot-amber';
    if (zoneId.indexOf('America/') === 0) return 'dot-indigo';
    if (zoneId.indexOf('Europe/') === 0 || zoneId === 'GMT' || zoneId === 'UTC') return 'dot-teal';
    return 'dot-sky';
  }

  function mapTimeZoneOptions() {
    return TIME_ZONES.map(function (tz) {
      return {
        value: tz.id,
        label: tz.label,
        dotClass: getZoneDotClass(tz.id)
      };
    });
  }

  function initTimeZoneConverter() {
    if (typeof document === 'undefined') return;

    var sourceMount = document.getElementById('tz-source-dropdown');
    var targetMount = document.getElementById('tz-target-dropdown');
    var dateInput = document.getElementById('tz-date-input');
    var timeInput = document.getElementById('tz-time-input');
    var swapBtn = document.getElementById('tz-swap-btn');
    var nowBtn = document.getElementById('tz-now-btn');
    var copyBtn = document.getElementById('tz-copy-btn');

    var sourceAbbrEl = document.getElementById('tz-source-abbr');
    var sourceDateEl = document.getElementById('tz-source-full-date');
    var sourceOffsetEl = document.getElementById('tz-source-offset');

    var targetAbbrEl = document.getElementById('tz-target-abbr');
    var targetTimeEl = document.getElementById('tz-converted-time');
    var target24hEl = document.getElementById('tz-converted-24h');
    var targetDateEl = document.getElementById('tz-converted-date');
    var targetOffsetEl = document.getElementById('tz-target-offset');
    var dayDiffChip = document.getElementById('tz-day-diff-chip');
    var hourDiffChip = document.getElementById('tz-hour-diff-chip');
    var dstChip = document.getElementById('tz-dst-status-chip');
    var validationBanner = document.getElementById('tz-validation');
    var validationText = document.getElementById('tz-validation-text');

    var windowGrid = document.getElementById('tz-window-grid');
    var windowAddMount = document.getElementById('tz-window-add-dropdown');
    var windowAddBtn = document.getElementById('tz-window-add-btn');
    var windowCopyBtn = document.getElementById('tz-window-copy-btn');
    var presetBtns = document.querySelectorAll('.tz-preset-pill[data-preset-tz]');

    if (!sourceMount || !targetMount) return;

    var pinnedZones = loadPinnedZones();
    var lastWindowCards = [];
    var tzOptions = mapTimeZoneOptions();
    var createDropdown = root.DailyToolkit && root.DailyToolkit.Utils && root.DailyToolkit.Utils.createPremiumDropdown;

    var sourceDropdown = createDropdown({
      variant: 'form',
      triggerId: 'tz-source-select',
      ariaLabel: 'Source Time Zone',
      options: tzOptions,
      value: 'Asia/Kolkata',
      onChange: function () { render(); }
    });
    sourceMount.appendChild(sourceDropdown.el);

    var targetDropdown = createDropdown({
      variant: 'form',
      triggerId: 'tz-target-select',
      ariaLabel: 'Target Time Zone',
      options: tzOptions,
      value: 'America/New_York',
      onChange: function () { render(); }
    });
    targetMount.appendChild(targetDropdown.el);

    var windowAddDropdown = null;
    if (windowAddMount) {
      windowAddDropdown = createDropdown({
        variant: 'compact',
        triggerId: 'tz-window-add-select',
        ariaLabel: 'Pin a time zone',
        options: tzOptions,
        value: TIME_ZONES[0].id
      });
      windowAddMount.appendChild(windowAddDropdown.el);
    }

    function setToNow() {
      var now = new Date();
      var formatted = formatDateInputInZone(now, sourceDropdown.getValue());
      dateInput.value = formatted.dateStr;
      timeInput.value = formatted.timeStr;
      render();
    }

    function render() {
      var res = convertDateTime(dateInput.value, timeInput.value, sourceDropdown.getValue(), targetDropdown.getValue());
      if (res.status !== 'ok') {
        targetTimeEl.textContent = '—';
        target24hEl.textContent = '';
        targetDateEl.textContent = res.message;
        sourceAbbrEl.textContent = '—';
        targetAbbrEl.textContent = '—';
        validationBanner.hidden = true;
        return;
      }

      sourceAbbrEl.textContent = res.source.abbr;
      sourceDateEl.textContent = res.source.fullDate;
      sourceOffsetEl.textContent = res.source.offsetLabel;

      targetAbbrEl.textContent = res.target.abbr;
      targetTimeEl.textContent = res.target.time12;
      target24hEl.textContent = '24-hour: ' + res.target.time24 + ' ' + res.target.abbr;
      targetDateEl.textContent = res.target.fullDate;
      targetOffsetEl.textContent = res.target.offsetLabel;

      dayDiffChip.textContent = res.dayDiffLabel;
      dayDiffChip.classList.toggle('is-day-shift', res.dayDiff !== 0);

      hourDiffChip.textContent = res.hourDiffLabel;

      if (res.target.observesDst) {
        dstChip.textContent = res.target.isDst ? 'DST Active (Daylight)' : 'Standard Time';
        dstChip.classList.toggle('is-dst', res.target.isDst);
      } else {
        dstChip.textContent = 'No DST observed';
        dstChip.classList.remove('is-dst');
      }

      if (res.adjustedForDstGap) {
        validationText.textContent = 'Note: That local time falls inside a Daylight Saving Time transition gap and was adjusted automatically.';
        validationBanner.className = 'validation-banner info-banner';
        validationBanner.hidden = false;
      } else {
        validationBanner.hidden = true;
      }

      renderSendWindowBoard(res.instant);
    }

    function renderSendWindowBoard(instant) {
      if (!windowGrid) return;
      lastWindowCards = buildSendWindowCardsData(instant, pinnedZones, sourceDropdown.getValue());
      windowGrid.innerHTML = '';

      lastWindowCards.forEach(function (card) {
        var isTarget = card.id === targetDropdown.getValue();
        var el = document.createElement('div');
        el.className = 'tz-window-card' + (isTarget ? ' is-target-zone' : '');

        var top = document.createElement('div');
        top.className = 'tz-window-card-top';

        var badge = document.createElement('span');
        badge.className = 'tz-dst-pill';
        badge.textContent = card.abbr + ' · ' + card.offsetLabel;
        top.appendChild(badge);

        if (pinnedZones.length > 1) {
          var removeBtn = document.createElement('button');
          removeBtn.type = 'button';
          removeBtn.className = 'tz-window-remove-btn';
          removeBtn.setAttribute('aria-label', 'Unpin ' + card.label);
          removeBtn.title = 'Unpin zone';
          removeBtn.innerHTML = '&times;';
          removeBtn.addEventListener('click', function () {
            pinnedZones = pinnedZones.filter(function (id) { return id !== card.id; });
            savePinnedZones(pinnedZones);
            render();
          });
          top.appendChild(removeBtn);
        }

        var nameEl = document.createElement('div');
        nameEl.className = 'tz-window-zone-name';
        nameEl.textContent = card.label;

        var timeEl = document.createElement('div');
        timeEl.className = 'tz-window-time mono-num';
        timeEl.textContent = card.time12;

        var dateRow = document.createElement('div');
        dateRow.className = 'tz-window-date-row';
        dateRow.textContent = card.shortDate + ' · ' + card.time24;

        var footer = document.createElement('div');
        footer.className = 'tz-window-card-footer';

        var statusPill = document.createElement('span');
        statusPill.className = 'tz-suitability-pill tone-' + card.windowTone;
        statusPill.textContent = card.windowLabel;
        footer.appendChild(statusPill);

        var targetBtn = document.createElement('button');
        targetBtn.type = 'button';
        targetBtn.className = 'tz-set-target-btn';
        targetBtn.textContent = isTarget ? 'Active Target' : 'Set Target';
        targetBtn.disabled = isTarget;
        targetBtn.addEventListener('click', function () {
          targetDropdown.setValue(card.id);
          render();
        });
        footer.appendChild(targetBtn);

        el.appendChild(top);
        el.appendChild(nameEl);
        el.appendChild(timeEl);
        el.appendChild(dateRow);
        el.appendChild(footer);

        windowGrid.appendChild(el);
      });
    }

    if (windowAddBtn && windowAddDropdown) {
      windowAddBtn.addEventListener('click', function () {
        var nextId = windowAddDropdown.getValue();
        if (!nextId) return;
        if (pinnedZones.indexOf(nextId) === -1) {
          pinnedZones.push(nextId);
          savePinnedZones(pinnedZones);
          render();
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.showToast('Zone pinned to Send Window Board');
          }
        } else if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('Zone is already pinned');
        }
      });
    }

    if (windowCopyBtn) {
      windowCopyBtn.addEventListener('click', function () {
        if (!lastWindowCards.length) return;
        var summaryLines = ['Campaign Send Window Schedule:'];
        lastWindowCards.forEach(function (c) {
          summaryLines.push('- ' + c.abbr + ': ' + c.shortDate + ', ' + c.time12 + ' (' + c.windowLabel + ')');
        });
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.copyToClipboard(summaryLines.join('\n')).then(function (ok) {
            if (ok) {
              root.DailyToolkit.Utils.showToast('All send window times copied');
            }
          });
        }
      });
    }

    presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var presetTz = btn.getAttribute('data-preset-tz');
        var presetTime = btn.getAttribute('data-preset-time');
        if (!presetTz || !presetTime) return;
        sourceDropdown.setValue(presetTz);
        if (!dateInput.value) {
          dateInput.value = formatDateInputInZone(new Date(), presetTz).dateStr;
        }
        timeInput.value = presetTime;
        render();
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('Send window set to ' + btn.textContent);
        }
      });
    });

    dateInput.addEventListener('input', render);
    timeInput.addEventListener('input', render);

    swapBtn.addEventListener('click', function () {
      var prevSource = sourceDropdown.getValue();
      sourceDropdown.setValue(targetDropdown.getValue());
      targetDropdown.setValue(prevSource);
      render();
    });

    nowBtn.addEventListener('click', function () {
      setToNow();
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Updated to current time');
      }
    });

    copyBtn.addEventListener('click', function () {
      var text = targetDateEl.textContent + ' at ' + targetTimeEl.textContent + ' ' + targetAbbrEl.textContent + ' (' + targetOffsetEl.textContent + ')';
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.copyToClipboard(text).then(function (ok) {
          if (ok) {
            root.DailyToolkit.Utils.showToast('Converted time copied');
          }
        });
      }
    });

    setToNow();
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.TimeZone = {
    TIME_ZONES: TIME_ZONES,
    convertDateTime: convertDateTime,
    getZoneMeta: getZoneMeta,
    formatDateInputInZone: formatDateInputInZone,
    classifySendWindow: classifySendWindow,
    buildSendWindowCardsData: buildSendWindowCardsData,
    init: initTimeZoneConverter
  };
})(typeof window !== 'undefined' ? window : globalThis);
