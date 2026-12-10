(function (root) {
  'use strict';

  var TEMPLATES = {
    followup: {
      defaultSubject: 'Following up on our recent conversation',
      openings: {
        professional: 'I hope your week is going well. I am writing to follow up on our recent discussion regarding {subject}.',
        polite: 'I hope you are doing well. I wanted to kindly follow up regarding {subject} whenever you have a moment.',
        friendly: 'Hope you are having a great week! Just checking back in on {subject}.',
        crisp: 'Following up on {subject} to keep things moving forward.'
      },
      closings: {
        professional: 'Please let me know if you need any additional context or if there is a convenient time to connect.',
        polite: 'Thank you very much for your time and consideration. Please feel free to share any updates when convenient.',
        friendly: 'Let me know what you think, and happy to jump on a quick call if helpful!',
        crisp: 'Please share your update or let me know next steps.'
      },
      signoffs: {
        professional: 'Best regards,',
        polite: 'Warm regards,',
        friendly: 'Best,',
        crisp: 'Thanks,'
      },
      fallbackBody: 'I wanted to check in on the current status and confirm our next steps so we stay aligned on the timeline.'
    },
    taskUpdate: {
      defaultSubject: 'Status update: Current task progress',
      openings: {
        professional: 'Here is a brief update on the progress for {subject}.',
        polite: 'I wanted to share a quick progress update regarding {subject} for your visibility.',
        friendly: 'Quick update on how things are progressing with {subject}!',
        crisp: 'Status update on {subject}:'
      },
      closings: {
        professional: 'Please let me know if you have any questions or would like to review any part of this in detail.',
        polite: 'Thank you for your guidance and support. Please let me know if any adjustments are needed.',
        friendly: 'Let me know if you have any questions or want to chat through anything!',
        crisp: 'Let me know if any blockers need attention.'
      },
      signoffs: {
        professional: 'Best regards,',
        polite: 'Sincerely,',
        friendly: 'Thanks!',
        crisp: 'Best,'
      },
      fallbackBody: 'All planned milestones remain on track, and the next set of deliverables is underway.'
    },
    escalation: {
      defaultSubject: 'Action needed: Escalation regarding blocker',
      openings: {
        professional: 'I am reaching out to escalate an urgent issue affecting {subject} that requires timely attention.',
        polite: 'I apologize for the inconvenience, and I would appreciate your help in escalating a critical matter regarding {subject}.',
        friendly: 'Flagging an important issue around {subject} that needs a quick escalation so we can stay on track.',
        crisp: 'Escalating an urgent blocker impacting {subject}:'
      },
      closings: {
        professional: 'Could we align on an immediate owner and resolution timeline today? Your guidance is appreciated.',
        polite: 'We would be very grateful for your prompt assistance in helping resolve this bottleneck.',
        friendly: 'Appreciate your help getting eyes on this quickly so we can unblock the team.',
        crisp: 'Please advise on next steps and priority handling today.'
      },
      signoffs: {
        professional: 'Regards,',
        polite: 'Thank you,',
        friendly: 'Thanks,',
        crisp: 'Regards,'
      },
      fallbackBody: 'This issue is currently blocking downstream progress and requires prioritization to avoid schedule impact.'
    },
    supportTicket: {
      defaultSubject: 'Support request: Assistance needed',
      openings: {
        professional: 'I am submitting this request for assistance regarding {subject}.',
        polite: 'Thank you in advance for your help. I would like to request support with {subject}.',
        friendly: 'Hi there! Reaching out for a bit of help with {subject}.',
        crisp: 'Support request regarding {subject}:'
      },
      closings: {
        professional: 'Please let me know if you require screenshots, logs, or additional details to investigate.',
        polite: 'Thank you kindly for looking into this. Please let me know if I can provide any helpful details.',
        friendly: 'Happy to share any extra details if needed—thanks so much for taking a look!',
        crisp: 'Please share a ticket reference or ETA when available.'
      },
      signoffs: {
        professional: 'Thank you,',
        polite: 'Warm regards,',
        friendly: 'Thanks so much,',
        crisp: 'Thanks,'
      },
      fallbackBody: 'Please review the details below and let us know the recommended troubleshooting steps or resolution timeline.'
    },
    infoRequest: {
      defaultSubject: 'Request for information',
      openings: {
        professional: 'I am writing to request a few details regarding {subject} to help complete our review.',
        polite: 'I hope you are well. When you have a moment, could you please share some information regarding {subject}?',
        friendly: 'Hope your day is going well! Could you help share a few details on {subject}?',
        crisp: 'Requesting key details on {subject}:'
      },
      closings: {
        professional: 'Having these details by your earliest convenience will help us finalize our next steps.',
        polite: 'Thank you very much for your help and time in providing this information.',
        friendly: 'Thanks in advance—really appreciate the help!',
        crisp: 'Please reply with the requested details when ready.'
      },
      signoffs: {
        professional: 'Best regards,',
        polite: 'Kind regards,',
        friendly: 'Best,',
        crisp: 'Thanks,'
      },
      fallbackBody: 'Could you please confirm the current specifications, timeline, and any relevant documentation we should reference?'
    },
    general: {
      defaultSubject: 'Quick note regarding upcoming work',
      openings: {
        professional: 'I hope this message finds you well. I am writing to share an update regarding {subject}.',
        polite: 'I hope you are having a pleasant day. I wanted to reach out regarding {subject}.',
        friendly: 'Hope you are doing well! Wanted to send a quick note about {subject}.',
        crisp: 'Regarding {subject}:'
      },
      closings: {
        professional: 'Please let me know your thoughts or if you would like to discuss further.',
        polite: 'Thank you for your time, and please feel free to reach out with any questions.',
        friendly: 'Let me know what you think!',
        crisp: 'Let me know if you have any questions.'
      },
      signoffs: {
        professional: 'Best regards,',
        polite: 'Warm regards,',
        friendly: 'Best,',
        crisp: 'Regards,'
      },
      fallbackBody: 'Please find the key details outlined below for your review.'
    }
  };

  function formatKeyPoints(rawPoints, tone) {
    var trimmed = String(rawPoints || '').trim();
    if (!trimmed) return '';

    var lines = trimmed
      .split(/\r?\n/)
      .map(function (line) { return line.trim(); })
      .filter(function (line) { return line.length > 0; });

    if (lines.length === 1) {
      return lines[0];
    }

    return lines
      .map(function (line) {
        var cleaned = line.replace(/^[-*•]\s+/, '');
        return '- ' + cleaned;
      })
      .join('\n');
  }

  function buildGreeting(recipient, tone) {
    var name = String(recipient || '').trim();
    if (!name) {
      if (tone === 'friendly') return 'Hi there,';
      if (tone === 'crisp') return 'Hi,';
      return 'Hello,';
    }
    if (tone === 'friendly') return 'Hi ' + name + ',';
    if (tone === 'polite') return 'Dear ' + name + ',';
    if (tone === 'crisp') return 'Hi ' + name + ',';
    return 'Hello ' + name + ',';
  }

  /**
   * Generates a structured subject and body purely via deterministic templates.
   */
  function generateEmailDraft(options) {
    var templateKey = options && TEMPLATES[options.template] ? options.template : 'followup';
    var tone = options && options.tone ? options.tone : 'professional';
    if (!TEMPLATES[templateKey].openings[tone]) tone = 'professional';

    var tpl = TEMPLATES[templateKey];
    var subjectText = String((options && options.subject) || '').trim() || tpl.defaultSubject;
    var subjectRef = subjectText.charAt(0).toLowerCase() + subjectText.slice(1);

    var greeting = buildGreeting(options && options.recipient, tone);
    var opening = tpl.openings[tone].replace('{subject}', '"' + subjectText + '"');
    if (tone === 'crisp') {
      opening = tpl.openings[tone].replace('{subject}', subjectRef);
    }

    var formattedPoints = formatKeyPoints(options && options.points, tone);
    var middle = formattedPoints || tpl.fallbackBody;
    var closing = tpl.closings[tone];
    var signoff = tpl.signoffs[tone];

    var body = [
      greeting,
      '',
      opening,
      '',
      middle,
      '',
      closing,
      '',
      signoff,
      '[Your Name]'
    ].join('\n');

    return {
      subject: subjectText,
      body: body
    };
  }

  var TEMPLATE_OPTIONS = [
    { value: 'followup', label: 'Professional Follow-up', dotClass: 'dot-indigo' },
    { value: 'taskUpdate', label: 'Task Update', dotClass: 'dot-teal' },
    { value: 'escalation', label: 'Issue Escalation', dotClass: 'dot-rose' },
    { value: 'supportTicket', label: 'Support Ticket', dotClass: 'dot-amber' },
    { value: 'infoRequest', label: 'Request for Information', dotClass: 'dot-blue' },
    { value: 'general', label: 'General Professional Email', dotClass: 'dot-slate' }
  ];

  function initEmailWriter() {
    if (typeof document === 'undefined') return;

    var templateMount = document.getElementById('email-template-dropdown');
    var recipientEl = document.getElementById('email-recipient');
    var subjectEl = document.getElementById('email-subject');
    var pointsEl = document.getElementById('email-points');
    var tonePills = document.querySelectorAll('.tone-pill');

    var generateBtn = document.getElementById('email-generate-btn');
    var resetBtn = document.getElementById('email-reset-btn');
    var copyBtn = document.getElementById('email-copy-btn');

    var draftSubjectEl = document.getElementById('email-draft-subject');
    var draftBodyEl = document.getElementById('email-draft-body');
    var syncStatusEl = document.getElementById('email-sync-status');
    var wordCountEl = document.getElementById('email-word-count');
    var copyFeedbackEl = document.getElementById('email-copy-feedback');

    if (!templateMount) return;

    var activeTone = 'professional';
    var hasManualEdits = false;
    var copyFeedbackTimer = null;

    var createDropdown = root.DailyToolkit && root.DailyToolkit.Utils && root.DailyToolkit.Utils.createPremiumDropdown;
    var templateDropdown = createDropdown({
      variant: 'form',
      triggerId: 'email-template',
      ariaLabel: 'Template',
      options: TEMPLATE_OPTIONS,
      value: 'followup',
      onChange: function () {
        applyGeneratedDraft(false);
      }
    });
    templateMount.appendChild(templateDropdown.el);

    function updateCounts() {
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;
      var counts = Utils.countWordsAndChars(draftBodyEl.value);
      wordCountEl.textContent = counts.words + ' words · ' + counts.chars + ' chars';
    }

    function applyGeneratedDraft(forceOverwrite) {
      if (hasManualEdits && !forceOverwrite) {
        return;
      }
      var draft = generateEmailDraft({
        template: templateDropdown.getValue(),
        tone: activeTone,
        recipient: recipientEl.value,
        subject: subjectEl.value,
        points: pointsEl.value
      });
      draftSubjectEl.value = draft.subject;
      draftBodyEl.value = draft.body;
      hasManualEdits = false;
      syncStatusEl.textContent = 'Template draft ready — feel free to edit directly';
      updateCounts();
    }

    tonePills.forEach(function (pill) {
      pill.addEventListener('click', function () {
        activeTone = pill.getAttribute('data-tone');
        tonePills.forEach(function (p) {
          var isSel = p === pill;
          p.classList.toggle('active', isSel);
          p.setAttribute('aria-checked', isSel ? 'true' : 'false');
        });
        applyGeneratedDraft(false);
      });
    });

    [recipientEl, subjectEl, pointsEl].forEach(function (el) {
      el.addEventListener('input', function () {
        applyGeneratedDraft(false);
      });
    });

    [draftSubjectEl, draftBodyEl].forEach(function (el) {
      el.addEventListener('input', function () {
        hasManualEdits = true;
        syncStatusEl.textContent = 'Custom edits active — click "Generate Draft" to refresh from template';
        updateCounts();
      });
    });

    generateBtn.addEventListener('click', function () {
      applyGeneratedDraft(true);
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Email draft generated');
      }
    });

    resetBtn.addEventListener('click', function () {
      templateDropdown.setValue('followup');
      recipientEl.value = '';
      subjectEl.value = '';
      pointsEl.value = '';
      activeTone = 'professional';
      tonePills.forEach(function (p) {
        var isDefault = p.getAttribute('data-tone') === 'professional';
        p.classList.toggle('active', isDefault);
        p.setAttribute('aria-checked', isDefault ? 'true' : 'false');
      });
      hasManualEdits = false;
      applyGeneratedDraft(true);
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Email writer cleared');
      }
    });

    copyBtn.addEventListener('click', function () {
      var fullEmail = 'Subject: ' + draftSubjectEl.value.trim() + '\n\n' + draftBodyEl.value;
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;

      Utils.copyToClipboard(fullEmail).then(function (ok) {
        if (!ok) return;
        copyFeedbackEl.hidden = false;
        if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
        copyFeedbackTimer = setTimeout(function () {
          copyFeedbackEl.hidden = true;
        }, 2500);
        Utils.showToast('Email copied to clipboard');
      });
    });

    applyGeneratedDraft(true);
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Email = {
    TEMPLATES: TEMPLATES,
    generateEmailDraft: generateEmailDraft,
    init: initEmailWriter
  };
})(typeof window !== 'undefined' ? window : globalThis);
