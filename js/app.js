(function (root) {
  'use strict';

  var ACTIVE_TOOL_KEY = 'dailyWorkToolkit.activeTool';

  function initNavigation() {
    var navButtons = document.querySelectorAll('.nav-item[data-tool]');
    var panels = document.querySelectorAll('.tool-panel');

    function activateTool(toolName, updateHash) {
      var found = false;
      navButtons.forEach(function (btn) {
        var isMatch = btn.getAttribute('data-tool') === toolName;
        if (isMatch) found = true;
        btn.classList.toggle('active', isMatch);
        btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
      });

      if (!found) return;

      panels.forEach(function (panel) {
        var isMatch = panel.id === 'panel-' + toolName;
        panel.hidden = !isMatch;
        panel.classList.toggle('active', isMatch);
      });

      try {
        localStorage.setItem(ACTIVE_TOOL_KEY, toolName);
      } catch (e) {
        // Ignore storage errors
      }

      if (updateHash && typeof history !== 'undefined' && history.replaceState) {
        history.replaceState(null, '', '#' + toolName);
      }
    }

    navButtons.forEach(function (btn, index) {
      btn.addEventListener('click', function () {
        activateTool(btn.getAttribute('data-tool'), true);
      });

      btn.addEventListener('keydown', function (event) {
        var nextIndex = null;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          nextIndex = (index + 1) % navButtons.length;
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          nextIndex = (index - 1 + navButtons.length) % navButtons.length;
        }
        if (nextIndex !== null) {
          event.preventDefault();
          navButtons[nextIndex].focus();
          activateTool(navButtons[nextIndex].getAttribute('data-tool'), true);
        }
      });
    });

    // Restore from URL hash or saved tab
    var hashTool = window.location.hash ? window.location.hash.replace('#', '') : '';
    var savedTool = '';
    try {
      savedTool = localStorage.getItem(ACTIVE_TOOL_KEY) || '';
    } catch (e) {
      savedTool = '';
    }
    var initialTool = hashTool || savedTool || 'percentage';
    if (!document.getElementById('panel-' + initialTool)) {
      initialTool = 'percentage';
    }
    activateTool(initialTool, false);
  }

  document.addEventListener('DOMContentLoaded', function () {
    initNavigation();
    if (root.DailyToolkit) {
      if (root.DailyToolkit.Percentage) root.DailyToolkit.Percentage.init();
      if (root.DailyToolkit.TimeZone) root.DailyToolkit.TimeZone.init();
      if (root.DailyToolkit.Email) root.DailyToolkit.Email.init();
      if (root.DailyToolkit.Formatter) root.DailyToolkit.Formatter.init();
      if (root.DailyToolkit.Checklist) root.DailyToolkit.Checklist.init();
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
