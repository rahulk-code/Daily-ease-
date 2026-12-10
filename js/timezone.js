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

  function initTimeZoneConverter() {
    if (typeof document === 'undefined') return;

    var sourceSelect = document.getElementById('tz-source-select');
    var targetSelect = document.getElementById('tz-target-select');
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

    TIME_ZONES.forEach(function (tz) {
      var opt1 = document.createElement('option');
      opt1.value = tz.id;
      opt1.textContent = tz.label;
      sourceSelect.appendChild(opt1);

      var opt2 = document.createElement('option');
      opt2.value = tz.id;
      opt2.textContent = tz.label;
      targetSelect.appendChild(opt2);
    });

    // Sensible defaults: IST -> US Eastern (EST/EDT)
    sourceSelect.value = 'Asia/Kolkata';
    targetSelect.value = 'America/New_York';

    function setToNow() {
      var now = new Date();
      var formatted = formatDateInputInZone(now, sourceSelect.value);
      dateInput.value = formatted.dateStr;
      timeInput.value = formatted.timeStr;
      render();
    }

    function render() {
      var res = convertDateTime(dateInput.value, timeInput.value, sourceSelect.value, targetSelect.value);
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
    }

    sourceSelect.addEventListener('change', render);
    targetSelect.addEventListener('change', render);
    dateInput.addEventListener('input', render);
    timeInput.addEventListener('input', render);

    swapBtn.addEventListener('click', function () {
      var prevSource = sourceSelect.value;
      sourceSelect.value = targetSelect.value;
      targetSelect.value = prevSource;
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
    init: initTimeZoneConverter
  };
})(typeof window !== 'undefined' ? window : globalThis);
