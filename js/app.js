(function (root) {
  'use strict';

  var ACTIVE_TOOL_KEY = 'dailyWorkToolkit.activeTool';

  function getActiveToolKey() {
    if (root.DailyToolkit && root.DailyToolkit.AuthClient && root.DailyToolkit.AuthClient.getUser()) {
      return root.DailyToolkit.AuthClient.getUserStorageKey(ACTIVE_TOOL_KEY);
    }
    return ACTIVE_TOOL_KEY;
  }

  function initNavigation() {
    var navButtons = document.querySelectorAll('.nav-item[data-tool]');
    var panels = document.querySelectorAll('.tool-panel');

    function activateTool(toolName, updateHash) {
      if (toolName === 'admin') {
        var user = root.DailyToolkit && root.DailyToolkit.AuthClient && root.DailyToolkit.AuthClient.getUser();
        if (!user || user.role !== 'Admin') {
          toolName = 'percentage';
        } else if (root.DailyToolkit.Admin && root.DailyToolkit.Admin.loadUsers) {
          root.DailyToolkit.Admin.loadUsers();
          if (root.DailyToolkit.Admin.loadBackups) root.DailyToolkit.Admin.loadBackups();
        }
      }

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
        localStorage.setItem(getActiveToolKey(), toolName);
      } catch (e) {
        // Ignore storage errors
      }

      if (root.DailyToolkit && root.DailyToolkit.AuthClient && root.DailyToolkit.AuthClient.getUser()) {
        root.DailyToolkit.AuthClient.saveUserModule('activeTool', { toolName: toolName }, 'Active Tool').catch(function () {});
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

  function initLiveWorkspaceBar() {
    var greetingEl = document.getElementById('live-greeting');
    var clockEl = document.getElementById('live-clock-pill');
    if (!greetingEl && !clockEl) return;

    function updateClock() {
      var now = new Date();
      var hour = now.getHours();
      var greeting = 'Good evening';
      if (hour < 12) greeting = 'Good morning';
      else if (hour < 17) greeting = 'Good afternoon';

      if (greetingEl) {
        greetingEl.textContent = greeting + ' — Email & Daily Operations Workspace';
      }
      if (clockEl) {
        var datePart = now.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
        var timePart = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
        clockEl.textContent = datePart + ' · ' + timePart;
      }
    }

    updateClock();
    setInterval(updateClock, 30000);
  }

  function initAccountMenu(user, navApi) {
    if (!user) return;
    var menuWrap = document.getElementById('account-menu-wrap');
    if (menuWrap) menuWrap.hidden = false;
    var greetingEl = document.getElementById('live-greeting');
    var avatarEl = document.getElementById('account-avatar');
    var nameEl = document.getElementById('account-name');
    var ddNameEl = document.getElementById('account-dd-name');
    var ddRoleEl = document.getElementById('account-dd-role');
    var trigger = document.getElementById('account-trigger');
    var dropdown = document.getElementById('account-dropdown');
    var adminTab = document.getElementById('tab-admin');
    var adminMenuBtn = document.getElementById('menu-admin-dashboard');

    var firstName = String(user.fullName || user.username || 'User').split(' ')[0];
    if (greetingEl) greetingEl.textContent = 'Welcome back, ' + firstName + '!';
    if (avatarEl) avatarEl.textContent = firstName.charAt(0).toUpperCase();
    if (nameEl) nameEl.textContent = user.fullName || user.username;
    if (ddNameEl) ddNameEl.textContent = user.fullName || user.username;
    if (ddRoleEl) ddRoleEl.textContent = user.role;

    if (user.role === 'Admin') {
      if (adminTab) adminTab.hidden = false;
      if (adminMenuBtn) adminMenuBtn.hidden = false;
    }

    if (trigger && dropdown) {
      trigger.addEventListener('click', function (e) {
        e.stopPropagation();
        var willOpen = dropdown.hidden;
        dropdown.hidden = !willOpen;
        trigger.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
    }

    document.addEventListener('click', function (e) {
      if (dropdown && !dropdown.hidden && !e.target.closest('#account-menu-wrap')) {
        dropdown.hidden = true;
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
      }
    });

    var myAcctBtn = document.getElementById('menu-my-account');
    if (myAcctBtn) {
      myAcctBtn.addEventListener('click', function () {
        if (dropdown) dropdown.hidden = true;
        document.getElementById('acct-fullname').textContent = user.fullName || '—';
        document.getElementById('acct-username').textContent = user.username || '—';
        document.getElementById('acct-email').textContent = user.email || 'Not set';
        document.getElementById('acct-role').textContent = user.role || 'User';
        document.getElementById('acct-last-login').textContent = user.lastLogin
          ? new Date(user.lastLogin).toLocaleString()
          : 'Current session';
        document.getElementById('my-account-modal').hidden = false;
      });
    }

    var changePwBtn = document.getElementById('menu-change-password');
    if (changePwBtn) {
      changePwBtn.addEventListener('click', function () {
        if (dropdown) dropdown.hidden = true;
        document.getElementById('change-pw-modal').hidden = false;
      });
    }

    if (adminMenuBtn) {
      adminMenuBtn.addEventListener('click', function () {
        if (dropdown) dropdown.hidden = true;
        if (navApi && navApi.activateTool) navApi.activateTool('admin', true);
      });
    }

    var logoutBtn = document.getElementById('menu-logout');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', function () {
        root.DailyToolkit.AuthClient.logout();
      });
    }

    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var modal = document.getElementById(btn.getAttribute('data-close-modal'));
        if (modal) modal.hidden = true;
      });
    });

    var cpLogoutBtn = document.getElementById('cp-logout-btn');
    if (cpLogoutBtn) {
      cpLogoutBtn.addEventListener('click', function () {
        root.DailyToolkit.AuthClient.logout();
      });
    }

    var wasForcedPwChange = Boolean(user.mustChangePassword);
    if (wasForcedPwChange) {
      var cpModal = document.getElementById('change-pw-modal');
      var cpNotice = document.getElementById('change-pw-notice');
      var cpCancel = document.getElementById('cp-cancel-btn');
      var cpCloseX = document.getElementById('cp-close-x');
      if (cpNotice) cpNotice.hidden = false;
      if (cpCancel) cpCancel.hidden = true;
      if (cpCloseX) cpCloseX.hidden = true;
      if (cpLogoutBtn) cpLogoutBtn.hidden = false;
      if (cpModal) cpModal.hidden = false;
    }

    var cpForm = document.getElementById('change-pw-form');
    if (cpForm) {
      cpForm.addEventListener('submit', async function (e) {
        e.preventDefault();
        var currentPassword = document.getElementById('cp-current').value;
        var newPassword = document.getElementById('cp-new').value;
        try {
          await root.DailyToolkit.AuthClient.changePassword(currentPassword, newPassword);
          cpForm.reset();
          document.getElementById('change-pw-modal').hidden = true;
          if (root.DailyToolkit.Utils && root.DailyToolkit.Utils.showToast) {
            root.DailyToolkit.Utils.showToast('Password updated successfully');
          }
          if (wasForcedPwChange) {
            globalThis.location.reload();
          }
        } catch (err) {
          if (root.DailyToolkit.Utils && root.DailyToolkit.Utils.showToast) {
            root.DailyToolkit.Utils.showToast(err.message || 'Failed to update password');
          }
        }
      });
    }
  }

  document.addEventListener('DOMContentLoaded', async function () {
    var user = null;
    if (root.DailyToolkit && root.DailyToolkit.AuthClient) {
      var authState = await root.DailyToolkit.AuthClient.init();
      if (!authState) return;
      user = authState.loginHidden ? null : authState;
    }

    var navApi = initNavigation();
    initLiveWorkspaceBar();
    if (user) {
      initAccountMenu(user, navApi);
    }

    if (root.DailyToolkit) {
      if (root.DailyToolkit.Percentage) root.DailyToolkit.Percentage.init();
      if (root.DailyToolkit.TimeZone) root.DailyToolkit.TimeZone.init();
      if (root.DailyToolkit.Email) root.DailyToolkit.Email.init();
      if (root.DailyToolkit.Formatter) root.DailyToolkit.Formatter.init();
      if (root.DailyToolkit.Checklist) root.DailyToolkit.Checklist.init();
      if (root.DailyToolkit.Admin) root.DailyToolkit.Admin.init();
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
