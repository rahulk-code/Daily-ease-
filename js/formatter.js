(function (root) {
  'use strict';

  var ACTION_LABELS = {
    smartClean: 'Smart Clean',
    upper: 'UPPERCASE',
    lower: 'lowercase',
    title: 'Title Case',
    sentence: 'Sentence case',
    spaces: 'Extra Spaces Removed',
    duplicates: 'Deduplicated Lines',
    blanks: 'Blank Lines Removed',
    stripHtml: 'HTML Stripped',
    extractEmails: 'Emails Extracted',
    extractUrls: 'URLs Extracted',
    commaList: 'Comma List',
    bullets: 'Bullet List',
    sortAsc: 'Sorted A–Z'
  };

  var RAW_SOURCE_ACTIONS = {
    smartClean: true,
    stripHtml: true,
    extractEmails: true,
    extractUrls: true
  };

  var SAMPLE_IMAGE_DATA_URI = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='600' height='140' viewBox='0 0 600 140'%3E%3Crect width='600' height='140' rx='12' fill='%23B4532A'/%3E%3Ctext x='30' y='64' fill='%23FFFDF9' font-family='Arial,sans-serif' font-size='26' font-weight='bold'%3EMyrefinance Campaign Header%3C/text%3E%3Ctext x='30' y='98' fill='%23F7EAE0' font-family='Arial,sans-serif' font-size='15'%3EQA Preview Banner (600x140)%3C/text%3E%3C/svg%3E";

  var SAMPLE_OPS_TEXT = [
    '<!DOCTYPE html>',
    '<html>',
    '<head>',
    '  <meta charset="utf-8">',
    '  <style>',
    '    .email-card { max-width: 600px; margin: 0 auto; background-color: #FFFDF9; border: 1px solid #DDD0BC; border-radius: 14px; overflow: hidden; font-family: Arial, sans-serif; color: #2B2118; }',
    '    .cta-btn { display: inline-block; background-color: #2F7D5B; color: #FFFFFF !important; text-decoration: none; padding: 12px 22px; border-radius: 8px; font-weight: bold; }',
    '    @media only screen and (max-width: 480px) { .pad-box { padding: 16px !important; } .stack-col { display: block !important; width: 100% !important; } }',
    '  </style>',
    '</head>',
    '<body style="margin:0;padding:18px;background-color:#F4EDE0;">',
    '  <div class="email-card">',
    '    <img src="' + SAMPLE_IMAGE_DATA_URI + '" alt="Myrefinance Header Banner" width="600" height="140" style="display:block;width:100%;height:auto;" />',
    '    <div class="pad-box" style="padding:24px;">',
    '      <h2 style="margin:0 0 10px 0;color:#B4532A;font-size:21px;">Campaign QA &amp; Pre-Send Summary</h2>',
    '      <p style="margin:0 0 14px 0;line-height:1.6;">Hello Team,&nbsp;Please QA &ldquo;Myrefinance&rdquo; and &ldquo;RESOLUTE-YAHOO&rdquo; before 9:00 AM ET.</p>',
    '      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#F3E2D2;border-radius:8px;margin:14px 0;">',
    '        <tr>',
    '          <td class="stack-col" style="padding:12px 16px;font-size:13px;"><strong>Seed Boxes:</strong> qa.team@example.com, seed01@yahoo.com</td>',
    '          <td class="stack-col" style="padding:12px 16px;font-size:13px;"><strong>Status:</strong> Ready for QA</td>',
    '        </tr>',
    '      </table>',
    '      <p style="margin:0 0 16px 0;font-size:13px;">Landing link: https://example.com/refinance?utm_source=old&amp;utm_campaign=myrefinance</p>',
    '      <a href="https://example.com/offer?utm_source=old" class="cta-btn">Review Campaign Link</a>',
    '    </div>',
    '  </div>',
    '</body>',
    '</html>'
  ].join('\n');

  function decodeBasicEntities(str) {
    return String(str || '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;|&ldquo;|&rdquo;/gi, '"')
      .replace(/&#39;|&apos;|&lsquo;|&rsquo;/gi, "'")
      .replace(/&mdash;/gi, '—')
      .replace(/&ndash;/gi, '–')
      .replace(/&hellip;/gi, '…')
      .replace(/&copy;/gi, '©')
      .replace(/&reg;/gi, '®')
      .replace(/&trade;/gi, '™')
      .replace(/&bull;/gi, '•')
      .replace(/&#x([0-9a-f]+);/gi, function (_, hex) {
        var code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCharCode(code) : _;
      })
      .replace(/&#(\d+);/g, function (_, dec) {
        var code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCharCode(code) : _;
      });
  }

  function smartCleanText(raw) {
    var cleaned = String(raw || '')
      .replace(/[\u200B-\u200D\uFEFF]/g, '')
      .replace(/\u00A0/g, ' ')
      .replace(/\r\n?/g, '\n')
      .replace(/[“”]/g, '"')
      .replace(/[‘’]/g, "'");

    cleaned = cleaned
      .split('\n')
      .map(function (line) {
        return line.replace(/[ \t]+/g, ' ').trim();
      })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    // Capitalize sentence starts without altering domains or URLs
    cleaned = cleaned.replace(/(^|[.!?]\s+)([a-z])/g, function (_, prefix, ch) {
      return prefix + ch.toUpperCase();
    });

    return cleaned;
  }

  function isSafeImageUrl(url) {
    var trimmed = String(url || '').trim();
    return /^(https?:\/\/|data:image\/|\/\/)/i.test(trimmed);
  }

  function extractAttr(tagString, attrName) {
    var regex = new RegExp('\\b' + attrName + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i');
    var match = regex.exec(tagString);
    if (!match) return '';
    return decodeBasicEntities(String(match[1] || match[2] || match[3] || '').trim());
  }

  function extractHtmlImages(html) {
    var source = String(html || '');
    var found = [];
    var seen = new Set();

    function pushImage(rawSrc, alt, width, height, sourceType) {
      var src = decodeBasicEntities(String(rawSrc || '').trim());
      if (!src || seen.has(src)) return;
      seen.add(src);
      found.push({
        src: src,
        alt: String(alt || '').trim(),
        width: String(width || '').trim(),
        height: String(height || '').trim(),
        sourceType: sourceType || '<img>',
        isSafe: isSafeImageUrl(src)
      });
    }

    // 1. Standard <img> tags
    var imgTagRegex = /<img\b[^>]*>/gi;
    var tagMatch;
    while ((tagMatch = imgTagRegex.exec(source)) !== null) {
      var tag = tagMatch[0];
      var src = extractAttr(tag, 'src') || extractAttr(tag, 'data-src');
      if (src) {
        pushImage(
          src,
          extractAttr(tag, 'alt'),
          extractAttr(tag, 'width'),
          extractAttr(tag, 'height'),
          '<img>'
        );
      }
    }

    // 2. HTML background="..." attributes (common in email tables)
    var bgAttrRegex = /\bbackground\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
    var bgMatch;
    while ((bgMatch = bgAttrRegex.exec(source)) !== null) {
      var bgUrl = bgMatch[1] || bgMatch[2];
      if (bgUrl) pushImage(bgUrl, '', '', '', 'background');
    }

    // 3. CSS background-image: url(...)
    var cssUrlRegex = /url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]+))\s*\)/gi;
    var cssMatch;
    while ((cssMatch = cssUrlRegex.exec(source)) !== null) {
      var cssUrl = cssMatch[1] || cssMatch[2] || cssMatch[3];
      if (cssUrl) pushImage(cssUrl, '', '', '', 'css url()');
    }

    return found;
  }

  function hasHtmlMarkup(raw) {
    var s = String(raw || '');
    return /<!doctype\s+html/i.test(s) || /<\/?[a-z][a-z0-9-]*(?:\s+[^>]*)?>/i.test(s);
  }

  /**
   * Builds a sanitized, isolated HTML document ready for sandboxed iframe srcdoc rendering.
   * Preserves all internal <style> rules, media queries, inline styles, tables, colors, fonts,
   * spacing, images, and Outlook conditional structure while blocking scripts and unsafe URIs.
   */
  function buildRenderableHtmlDocument(rawHtml) {
    var sanitized = String(rawHtml || '')
      .replace(/<\s*(script|iframe|object|embed)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
      .replace(/<\s*(script|iframe|object|embed)\b[^>]*\/?>/gi, '')
      .replace(/<\s*meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/\b(href|src|action)\s*=\s*(?:"\s*(?:javascript|vbscript|data:text\/html)[^"]*"|'\s*(?:javascript|vbscript|data:text\/html)[^']*')/gi, '$1="#"');

    var baseTag = '<base target="_blank" rel="noopener noreferrer" />';

    if (/<!doctype\s+html/i.test(sanitized) || /<html\b/i.test(sanitized) || /<body\b/i.test(sanitized)) {
      if (/<head\b[^>]*>/i.test(sanitized)) {
        if (!/<base\b/i.test(sanitized)) {
          sanitized = sanitized.replace(/<head\b[^>]*>/i, function (m) {
            return m + '\n  ' + baseTag;
          });
        }
        return sanitized;
      }
      if (/<html\b[^>]*>/i.test(sanitized)) {
        return sanitized.replace(/<html\b[^>]*>/i, function (m) {
          return m + '\n<head>' + baseTag + '</head>';
        });
      }
      return baseTag + '\n' + sanitized;
    }

    return [
      '<!DOCTYPE html>',
      '<html>',
      '<head>',
      '  <meta charset="utf-8" />',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0" />',
      '  ' + baseTag,
      '  <style>',
      '    html, body { margin: 0; padding: 16px; background: #ffffff; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; color: #1f2937; box-sizing: border-box; }',
      '    img { max-width: 100%; height: auto; }',
      '  </style>',
      '</head>',
      '<body>',
      sanitized,
      '</body>',
      '</html>'
    ].join('\n');
  }

  /**
   * Formats HTML source into readable indented lines without mutating the user's input.
   */
  function formatHtmlSource(rawHtml) {
    var src = String(rawHtml || '').replace(/\r\n?/g, '\n').trim();
    if (!src) return '';

    // If source already spans multiple well-indented lines, preserve cleanly; otherwise indent tags
    var lineCount = src.split('\n').length;
    if (lineCount > 3 && /^\s+</m.test(src)) {
      return src;
    }

    var voidTags = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
    var tokens = src.replace(/>\s*</g, '>\n<').split('\n');
    var indent = 0;
    var out = [];

    tokens.forEach(function (rawLine) {
      var line = rawLine.trim();
      if (!line) return;

      if (/^<\/[a-z]/i.test(line)) {
        indent = Math.max(0, indent - 1);
      }

      var pad = new Array(indent + 1).join('  ');
      out.push(pad + line);

      var openMatch = /^<([a-z][a-z0-9-]*)\b[^>]*>$/i.exec(line);
      if (openMatch && !voidTags.test(openMatch[1]) && !/\/>$/.test(line) && !/<\/\1>$/i.test(line)) {
        indent++;
      }
    });

    return out.join('\n');
  }

  function escapeHtmlText(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function highlightTagToken(tagStr) {
    if (/^<!--/.test(tagStr)) {
      return '<span class="hl-comment">' + escapeHtmlText(tagStr) + '</span>';
    }
    if (/^<!doctype/i.test(tagStr)) {
      return '<span class="hl-doctype">' + escapeHtmlText(tagStr) + '</span>';
    }
    var m = /^<\/?\s*([a-zA-Z0-9:-]+)([\s\S]*?)(\/?)>$/.exec(tagStr);
    if (!m) return escapeHtmlText(tagStr);

    var isClosing = tagStr.charAt(1) === '/';
    var tagName = m[1];
    var attrsRaw = m[2];
    var selfClose = m[3];

    var attrsHighlighted = attrsRaw.replace(
      /(\s+[a-zA-Z0-9:-]+)(?:(\s*=\s*)("[^"]*"|'[^']*'|[^\s>]+))?/g,
      function (_, attrName, eq, attrVal) {
        var res = '<span class="hl-attr">' + escapeHtmlText(attrName) + '</span>';
        if (eq !== undefined) {
          res += escapeHtmlText(eq) + '<span class="hl-val">' + escapeHtmlText(attrVal) + '</span>';
        }
        return res;
      }
    );

    return '<span class="hl-bracket">&lt;' + (isClosing ? '/' : '') + '</span>' +
      '<span class="hl-tag">' + escapeHtmlText(tagName) + '</span>' +
      attrsHighlighted +
      '<span class="hl-bracket">' + escapeHtmlText(selfClose) + '&gt;</span>';
  }

  /**
   * Produces safe, syntax-highlighted HTML markup for the read-only HTML Source viewer.
   */
  function highlightHtmlSource(rawHtml) {
    var formatted = formatHtmlSource(rawHtml);
    if (!formatted) return '';
    var tokenRegex = /(<!--[\s\S]*?-->|<!doctype\b[^>]*>|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+[^<>]*)?\/?>)/gi;
    var result = '';
    var lastIndex = 0;
    var match;
    while ((match = tokenRegex.exec(formatted)) !== null) {
      if (match.index > lastIndex) {
        result += escapeHtmlText(formatted.slice(lastIndex, match.index));
      }
      result += highlightTagToken(match[0]);
      lastIndex = tokenRegex.lastIndex;
    }
    if (lastIndex < formatted.length) {
      result += escapeHtmlText(formatted.slice(lastIndex));
    }
    return result;
  }

  function formatText(action, input) {
    var text = String(input || '');

    switch (action) {
      case 'smartClean':
        return smartCleanText(text);

      case 'upper':
        return text.toUpperCase();

      case 'lower':
        return text.toLowerCase();

      case 'sentence':
        return text
          .toLowerCase()
          .replace(/(^|\n\s*|[.!?]\s+)([a-z])/g, function (_, prefix, ch) {
            return prefix + ch.toUpperCase();
          });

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

      case 'stripHtml': {
        var withImageMarkers = text
          .replace(/<\s*(head|script|style|noscript|xml|title)\b[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/<img\b[^>]*>/gi, function (imgTag) {
            var src = extractAttr(imgTag, 'src') || extractAttr(imgTag, 'data-src');
            var alt = extractAttr(imgTag, 'alt');
            if (!src && !alt) return '';
            if (alt && src) return '\n[Image: ' + alt + ' — ' + src + ']\n';
            return '\n[Image: ' + (src || alt) + ']\n';
          })
          .replace(/<\s*(br|hr)\s*\/?>/gi, '\n')
          .replace(/<\/\s*(td|th)\s*>\s*<\s*(td|th)\b/gi, ' | <$2')
          .replace(/<\/\s*(p|div|li|tr|h[1-6]|blockquote|section|header|footer)\s*>/gi, '\n')
          .replace(/<[^>]+>/g, '');
        return smartCleanText(decodeBasicEntities(withImageMarkers));
      }

      case 'extractEmails': {
        var matches = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
        var seenEmails = new Set();
        var outEmails = [];
        matches.forEach(function (email) {
          var key = email.toLowerCase();
          if (!seenEmails.has(key)) {
            seenEmails.add(key);
            outEmails.push(email);
          }
        });
        return outEmails.join('\n');
      }

      case 'extractUrls': {
        var urlMatches = text.match(/https?:\/\/[^\s<>"')]+/gi) || [];
        var seenUrls = new Set();
        var outUrls = [];
        urlMatches.forEach(function (url) {
          var cleanedUrl = decodeBasicEntities(url).replace(/[.,;:!?]+$/, '');
          if (!seenUrls.has(cleanedUrl)) {
            seenUrls.add(cleanedUrl);
            outUrls.push(cleanedUrl);
          }
        });
        return outUrls.join('\n');
      }

      case 'commaList': {
        var items = text
          .split(/[\r\n,]+/)
          .map(function (s) { return s.trim(); })
          .filter(Boolean);
        return items.join(', ');
      }

      case 'bullets': {
        var bulletLines = text
          .split(/\r?\n/)
          .map(function (line) {
            return line.trim().replace(/^[-*•]\s+/, '');
          })
          .filter(Boolean);
        return bulletLines.map(function (line) { return '- ' + line; }).join('\n');
      }

      case 'sortAsc': {
        var sortLines = text
          .split(/\r?\n/)
          .map(function (line) { return line.trim(); })
          .filter(Boolean);
        sortLines.sort(function (a, b) {
          return a.localeCompare(b, undefined, { sensitivity: 'base' });
        });
        return sortLines.join('\n');
      }

      default:
        return text;
    }
  }

  function applyFindReplace(text, findStr, replaceStr, matchCase) {
    var source = String(text || '');
    var needle = String(findStr || '');
    if (!needle) {
      return { text: source, count: 0 };
    }
    var escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var flags = matchCase ? 'g' : 'gi';
    var regex = new RegExp(escaped, flags);
    var count = 0;
    var replaced = source.replace(regex, function () {
      count++;
      return String(replaceStr || '');
    });
    return { text: replaced, count: count };
  }

  function initTextFormatter() {
    if (typeof document === 'undefined') return;

    var panesGridEl = document.getElementById('fmt-panes-grid');
    var inputEl = document.getElementById('fmt-input');
    var outputEl = document.getElementById('fmt-output');
    var inputCountsEl = document.getElementById('fmt-input-counts');
    var outputCountsEl = document.getElementById('fmt-output-counts');
    var appliedBadgeEl = document.getElementById('fmt-applied-badge');
    var resetOutputBtn = document.getElementById('fmt-reset-output-btn');
    var copyBtn = document.getElementById('fmt-copy-btn');
    var copyHtmlBtn = document.getElementById('fmt-copy-html-btn');
    var copyTextBtn = document.getElementById('fmt-copy-text-btn');
    var clearBtn = document.getElementById('fmt-clear-btn');
    var sampleBtn = document.getElementById('fmt-sample-btn');
    var copyFeedbackEl = document.getElementById('fmt-copy-feedback');
    var formatButtons = document.querySelectorAll('[data-fmt]');

    var findInput = document.getElementById('fmt-find-input');
    var replaceInput = document.getElementById('fmt-replace-input');
    var findCaseCheck = document.getElementById('fmt-find-case');
    var matchCountEl = document.getElementById('fmt-match-count');

    var outputModeBtns = document.querySelectorAll('[data-output-mode]');
    var modeVisualPanel = document.getElementById('fmt-mode-visual');
    var modeTextPanel = document.getElementById('fmt-mode-text');
    var modeSourcePanel = document.getElementById('fmt-mode-source');
    var visualToolbar = document.getElementById('fmt-visual-toolbar');
    var visualEmptyEl = document.getElementById('fmt-visual-empty');

    var htmlPreviewStage = document.getElementById('fmt-preview-stage');
    var htmlPreviewFrame = document.getElementById('fmt-html-preview-frame');
    var htmlPreviewRefreshBtn = document.getElementById('fmt-preview-refresh-btn');
    var htmlPreviewModeBtns = document.querySelectorAll('[data-preview-mode]');
    var sourceCodeEl = document.getElementById('fmt-source-code');

    var imagesPanel = document.getElementById('fmt-images-panel');
    var imagesGrid = document.getElementById('fmt-images-grid');
    var imagesCountEl = document.getElementById('fmt-images-count');
    var imagesAltWarnEl = document.getElementById('fmt-images-alt-warn');
    var copyImagesBtn = document.getElementById('fmt-copy-images-btn');

    if (!inputEl || !outputEl) return;

    var activeAction = 'smartClean';
    var activeOutputMode = 'text'; // 'visual' | 'text' | 'source'
    var previewMode = 'desktop'; // 'desktop' | 'mobile' | 'full'
    var hasFormatted = false;
    var baseFormattedText = '';
    var detectedImages = [];
    var copyTimer = null;

    function updateCounts() {
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;
      var inStats = Utils.countWordsAndChars(inputEl.value);
      var outStats = Utils.countWordsAndChars(outputEl.value);
      inputCountsEl.textContent = inStats.chars + ' chars · ' + inStats.words + ' words';
      outputCountsEl.textContent = outStats.chars + ' chars · ' + outStats.words + ' words';
    }

    function setActiveButton(action) {
      formatButtons.forEach(function (btn) {
        btn.classList.toggle('active-action', action !== null && btn.getAttribute('data-fmt') === action);
      });
    }

    function syncOutputModeUI() {
      outputModeBtns.forEach(function (btn) {
        var isMatch = btn.getAttribute('data-output-mode') === activeOutputMode;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });

      if (modeVisualPanel) modeVisualPanel.hidden = activeOutputMode !== 'visual';
      if (modeTextPanel) modeTextPanel.hidden = activeOutputMode !== 'text';
      if (modeSourcePanel) modeSourcePanel.hidden = activeOutputMode !== 'source';
      if (visualToolbar) visualToolbar.hidden = activeOutputMode !== 'visual';

      if (panesGridEl) {
        panesGridEl.classList.toggle('is-full-preview', activeOutputMode === 'visual' && previewMode === 'full');
      }

      if (htmlPreviewStage) {
        htmlPreviewStage.classList.toggle('is-desktop', previewMode === 'desktop');
        htmlPreviewStage.classList.toggle('is-mobile', previewMode === 'mobile');
        htmlPreviewStage.classList.toggle('is-full', previewMode === 'full');
      }

      htmlPreviewModeBtns.forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-preview-mode') === previewMode);
      });
    }

    function setOutputMode(mode) {
      if (mode !== 'visual' && mode !== 'text' && mode !== 'source') return;
      activeOutputMode = mode;
      syncOutputModeUI();
    }

    function renderHtmlPreviewAndSource() {
      var raw = inputEl.value;
      var isHtml = hasHtmlMarkup(raw);

      if (htmlPreviewFrame && htmlPreviewStage) {
        if (!isHtml) {
          htmlPreviewFrame.srcdoc = '';
          htmlPreviewStage.hidden = true;
          if (visualEmptyEl) visualEmptyEl.hidden = false;
        } else {
          htmlPreviewStage.hidden = false;
          if (visualEmptyEl) visualEmptyEl.hidden = true;
          htmlPreviewFrame.srcdoc = buildRenderableHtmlDocument(raw);
        }
      }

      if (sourceCodeEl) {
        sourceCodeEl.innerHTML = raw ? highlightHtmlSource(raw) : '';
      }
    }

    function renderImagesPanel() {
      if (!imagesPanel || !imagesGrid) return;
      detectedImages = extractHtmlImages(inputEl.value);

      if (detectedImages.length === 0) {
        imagesPanel.hidden = true;
        imagesGrid.innerHTML = '';
        return;
      }

      imagesPanel.hidden = false;
      if (imagesCountEl) {
        imagesCountEl.textContent = detectedImages.length + (detectedImages.length === 1 ? ' image' : ' images');
      }

      var missingAltCount = detectedImages.filter(function (im) { return !im.alt; }).length;
      if (imagesAltWarnEl) {
        if (missingAltCount > 0) {
          imagesAltWarnEl.textContent = missingAltCount + ' missing alt text';
          imagesAltWarnEl.hidden = false;
        } else {
          imagesAltWarnEl.hidden = true;
        }
      }

      imagesGrid.innerHTML = '';
      detectedImages.forEach(function (im, idx) {
        var card = document.createElement('div');
        card.className = 'fmt-image-card';

        var thumbWrap = document.createElement('div');
        thumbWrap.className = 'fmt-image-thumb-wrap';

        if (im.isSafe) {
          var imgEl = document.createElement('img');
          imgEl.className = 'fmt-image-thumb';
          imgEl.src = im.src;
          imgEl.alt = im.alt || ('HTML image ' + (idx + 1));
          imgEl.loading = 'lazy';

          var fallbackEl = document.createElement('div');
          fallbackEl.className = 'fmt-image-fallback';
          fallbackEl.textContent = 'Preview blocked or unreachable';
          fallbackEl.hidden = true;

          imgEl.addEventListener('error', function () {
            imgEl.hidden = true;
            fallbackEl.hidden = false;
          });

          imgEl.addEventListener('load', function () {
            if (imgEl.naturalWidth && dimBadge) {
              dimBadge.textContent = imgEl.naturalWidth + ' × ' + imgEl.naturalHeight + ' px';
              dimBadge.hidden = false;
            }
          });

          thumbWrap.appendChild(imgEl);
          thumbWrap.appendChild(fallbackEl);
        } else {
          var unsafeEl = document.createElement('div');
          unsafeEl.className = 'fmt-image-fallback';
          unsafeEl.textContent = 'Relative or unsupported image path';
          thumbWrap.appendChild(unsafeEl);
        }

        var metaWrap = document.createElement('div');
        metaWrap.className = 'fmt-image-meta';

        var badgesRow = document.createElement('div');
        badgesRow.className = 'fmt-image-badges';

        var srcTypeBadge = document.createElement('span');
        srcTypeBadge.className = 'count-pill mono-num';
        srcTypeBadge.textContent = '#' + (idx + 1) + ' ' + im.sourceType;
        badgesRow.appendChild(srcTypeBadge);

        var altBadge = document.createElement('span');
        altBadge.className = 'fmt-img-alt-badge ' + (im.alt ? 'has-alt' : 'missing-alt');
        altBadge.textContent = im.alt ? ('alt: ' + im.alt) : 'Missing alt text';
        badgesRow.appendChild(altBadge);

        var dimBadge = document.createElement('span');
        dimBadge.className = 'count-pill mono-num';
        if (im.width || im.height) {
          dimBadge.textContent = (im.width || '?') + ' × ' + (im.height || '?');
          dimBadge.hidden = false;
        } else {
          dimBadge.hidden = true;
        }
        badgesRow.appendChild(dimBadge);

        var urlText = document.createElement('div');
        urlText.className = 'fmt-image-url mono-num';
        urlText.textContent = im.src;
        urlText.title = im.src;

        var actionsRow = document.createElement('div');
        actionsRow.className = 'fmt-image-actions';

        var copyUrlBtn = document.createElement('button');
        copyUrlBtn.type = 'button';
        copyUrlBtn.className = 'btn btn-secondary btn-xs';
        copyUrlBtn.textContent = 'Copy URL';
        copyUrlBtn.addEventListener('click', function () {
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.copyToClipboard(im.src).then(function (ok) {
              if (ok) root.DailyToolkit.Utils.showToast('Image URL copied');
            });
          }
        });
        actionsRow.appendChild(copyUrlBtn);

        if (im.isSafe && !/^data:/i.test(im.src)) {
          var openLink = document.createElement('a');
          openLink.className = 'btn btn-ghost btn-xs';
          openLink.href = im.src;
          openLink.target = '_blank';
          openLink.rel = 'noopener noreferrer';
          openLink.textContent = 'Open';
          actionsRow.appendChild(openLink);
        }

        metaWrap.appendChild(badgesRow);
        metaWrap.appendChild(urlText);
        metaWrap.appendChild(actionsRow);

        card.appendChild(thumbWrap);
        card.appendChild(metaWrap);
        imagesGrid.appendChild(card);
      });
    }

    function renderFindReplaceAndStatus() {
      var findVal = findInput ? findInput.value : '';
      var replaceVal = replaceInput ? replaceInput.value : '';
      var matchCase = findCaseCheck ? !!findCaseCheck.checked : false;

      var fr = applyFindReplace(baseFormattedText, findVal, replaceVal, matchCase);
      outputEl.value = fr.text;

      if (matchCountEl) {
        if (findVal) {
          matchCountEl.textContent = fr.count + (fr.count === 1 ? ' match' : ' matches');
          matchCountEl.hidden = false;
        } else {
          matchCountEl.hidden = true;
        }
      }

      if (!inputEl.value) {
        appliedBadgeEl.hidden = true;
        resetOutputBtn.hidden = true;
        updateCounts();
        return;
      }

      var label = activeAction ? (ACTION_LABELS[activeAction] || 'Formatted') : 'Original';
      if (activeAction === 'extractEmails' && !fr.text) {
        appliedBadgeEl.textContent = 'No email addresses found';
      } else if (activeAction === 'extractUrls' && !fr.text) {
        appliedBadgeEl.textContent = 'No URLs found';
      } else if (activeAction === 'stripHtml' && detectedImages.length > 0 && fr.count === 0) {
        appliedBadgeEl.textContent = 'HTML Creative · ' + detectedImages.length + (detectedImages.length === 1 ? ' image' : ' images');
      } else if (activeAction === 'smartClean' && fr.text === inputEl.value && !findVal) {
        appliedBadgeEl.textContent = 'Smart Clean · Already clean (try Case or Ops tools)';
      } else if (fr.count > 0) {
        appliedBadgeEl.textContent = label + ' · ' + fr.count + ' replaced';
      } else {
        appliedBadgeEl.textContent = label;
      }
      appliedBadgeEl.hidden = false;
      resetOutputBtn.hidden = outputEl.value === inputEl.value && activeAction === null;
      updateCounts();
    }

    function runFromRawInput() {
      var raw = inputEl.value;
      var isHtml = hasHtmlMarkup(raw);

      if (isHtml && (activeAction === 'smartClean' || activeAction === 'stripHtml')) {
        activeAction = 'stripHtml';
        activeOutputMode = 'visual';
      } else if (!isHtml && activeOutputMode !== 'text') {
        activeOutputMode = 'text';
      }

      renderHtmlPreviewAndSource();
      renderImagesPanel();

      if (!raw) {
        baseFormattedText = '';
        outputEl.value = '';
        hasFormatted = false;
        setActiveButton(activeAction);
        syncOutputModeUI();
        renderFindReplaceAndStatus();
        return;
      }

      if (activeAction) {
        baseFormattedText = formatText(activeAction, raw);
        hasFormatted = true;
      } else {
        baseFormattedText = raw;
        hasFormatted = false;
      }
      setActiveButton(activeAction);
      syncOutputModeUI();
      renderFindReplaceAndStatus();
    }

    function copyTextWithFeedback(textToCopy, toastMessage) {
      var Utils = root.DailyToolkit && root.DailyToolkit.Utils;
      if (!Utils) return;
      if (!textToCopy) {
        Utils.showToast('Nothing to copy yet');
        return;
      }
      Utils.copyToClipboard(textToCopy).then(function (ok) {
        if (!ok) return;
        if (copyFeedbackEl) {
          copyFeedbackEl.hidden = false;
          if (copyTimer) clearTimeout(copyTimer);
          copyTimer = setTimeout(function () {
            copyFeedbackEl.hidden = true;
          }, 2500);
        }
        Utils.showToast(toastMessage);
      });
    }

    inputEl.addEventListener('input', runFromRawInput);

    formatButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-fmt');
        if (!inputEl.value && !outputEl.value) {
          if (root.DailyToolkit && root.DailyToolkit.Utils) {
            root.DailyToolkit.Utils.showToast('Paste or enter text in Original Text first');
          }
          inputEl.focus();
          return;
        }

        var useRaw = RAW_SOURCE_ACTIONS[action] || !hasFormatted;
        var sourceText = useRaw ? inputEl.value : baseFormattedText;
        baseFormattedText = formatText(action, sourceText);
        activeAction = action;
        hasFormatted = true;

        if (action === 'stripHtml' && hasHtmlMarkup(inputEl.value)) {
          activeOutputMode = 'visual';
        } else {
          activeOutputMode = 'text';
        }

        renderHtmlPreviewAndSource();
        renderImagesPanel();
        setActiveButton(action);
        syncOutputModeUI();
        renderFindReplaceAndStatus();
      });
    });

    outputModeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        setOutputMode(btn.getAttribute('data-output-mode'));
      });
    });

    htmlPreviewModeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-preview-mode');
        if (mode === 'mobile' || mode === 'full' || mode === 'desktop') {
          previewMode = mode;
          syncOutputModeUI();
        }
      });
    });

    if (htmlPreviewRefreshBtn) {
      htmlPreviewRefreshBtn.addEventListener('click', function () {
        if (htmlPreviewFrame) {
          htmlPreviewFrame.srcdoc = '';
          htmlPreviewFrame.srcdoc = hasHtmlMarkup(inputEl.value) ? buildRenderableHtmlDocument(inputEl.value) : '';
        }
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('HTML preview refreshed');
        }
      });
    }

    if (findInput) {
      findInput.addEventListener('input', function () {
        if (findInput.value && activeOutputMode !== 'text') setOutputMode('text');
        renderFindReplaceAndStatus();
      });
    }
    if (replaceInput) {
      replaceInput.addEventListener('input', function () {
        if (findInput && findInput.value && activeOutputMode !== 'text') setOutputMode('text');
        renderFindReplaceAndStatus();
      });
    }
    if (findCaseCheck) findCaseCheck.addEventListener('change', renderFindReplaceAndStatus);

    resetOutputBtn.addEventListener('click', function () {
      activeAction = null;
      hasFormatted = false;
      baseFormattedText = inputEl.value;
      if (findInput) findInput.value = '';
      if (replaceInput) replaceInput.value = '';
      setActiveButton(null);
      setOutputMode('text');
      renderFindReplaceAndStatus();
    });

    if (sampleBtn) {
      sampleBtn.addEventListener('click', function () {
        inputEl.value = SAMPLE_OPS_TEXT;
        activeAction = 'stripHtml';
        activeOutputMode = 'visual';
        runFromRawInput();
        if (root.DailyToolkit && root.DailyToolkit.Utils) {
          root.DailyToolkit.Utils.showToast('Sample HTML email creative loaded');
        }
      });
    }

    if (copyHtmlBtn) {
      copyHtmlBtn.addEventListener('click', function () {
        copyTextWithFeedback(inputEl.value, 'HTML source copied');
      });
    }

    if (copyTextBtn) {
      copyTextBtn.addEventListener('click', function () {
        var plain = hasHtmlMarkup(inputEl.value) && activeAction !== 'stripHtml'
          ? formatText('stripHtml', inputEl.value)
          : outputEl.value;
        copyTextWithFeedback(plain, 'Plain text copied');
      });
    }

    copyBtn.addEventListener('click', function () {
      var textToCopy = activeOutputMode === 'source' ? formatHtmlSource(inputEl.value) : outputEl.value;
      copyTextWithFeedback(textToCopy, activeOutputMode === 'source' ? 'Formatted HTML copied' : 'Formatted text copied');
    });

    if (copyImagesBtn) {
      copyImagesBtn.addEventListener('click', function () {
        if (!detectedImages.length) return;
        var urls = detectedImages.map(function (im) { return im.src; }).join('\n');
        copyTextWithFeedback(urls, 'All image URLs copied');
      });
    }

    clearBtn.addEventListener('click', function () {
      inputEl.value = '';
      outputEl.value = '';
      baseFormattedText = '';
      if (findInput) findInput.value = '';
      if (replaceInput) replaceInput.value = '';
      activeAction = 'smartClean';
      activeOutputMode = 'text';
      hasFormatted = false;
      setActiveButton('smartClean');
      syncOutputModeUI();
      renderHtmlPreviewAndSource();
      renderImagesPanel();
      renderFindReplaceAndStatus();
      if (root.DailyToolkit && root.DailyToolkit.Utils) {
        root.DailyToolkit.Utils.showToast('Text formatter cleared');
      }
    });

    setActiveButton(activeAction);
    syncOutputModeUI();
    updateCounts();
  }

  root.DailyToolkit = root.DailyToolkit || {};
  root.DailyToolkit.Formatter = {
    formatText: formatText,
    applyFindReplace: applyFindReplace,
    extractHtmlImages: extractHtmlImages,
    hasHtmlMarkup: hasHtmlMarkup,
    buildRenderableHtmlDocument: buildRenderableHtmlDocument,
    formatHtmlSource: formatHtmlSource,
    highlightHtmlSource: highlightHtmlSource,
    SAMPLE_OPS_TEXT: SAMPLE_OPS_TEXT,
    init: initTextFormatter
  };
})(typeof window !== 'undefined' ? window : globalThis);
