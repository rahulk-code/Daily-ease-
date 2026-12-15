(function (global) {
  'use strict';

  const DailyToolkit = global.DailyToolkit || (global.DailyToolkit = {});

  let currentUser = null;
  let csrfToken = null;
  let userPreferences = {};
  let loginHidden = false;
  let initPromise = null;

  async function apiFetch(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const headers = new Headers(options.headers || {});
    if (options.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }

    const res = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'same-origin',
    });

    if (res.status === 401 && !url.includes('/api/auth/login')) {
      global.location.replace('/login.html');
      throw new Error('Authentication required');
    }

    return res;
  }

  async function hydrateModulesFromServer() {
    if (!currentUser || currentUser.mustChangePassword) return;
    try {
      const [checklist, zones, activeTool] = await Promise.all([
        loadUserModule('checklist'),
        loadUserModule('sendWindowZones'),
        loadUserModule('activeTool'),
      ]);
      if (checklist && typeof localStorage !== 'undefined') {
        localStorage.setItem(getUserStorageKey('dailyWorkToolkit.weeklyChecklist.v2'), JSON.stringify(checklist));
      }
      if (Array.isArray(zones) && zones.length > 0 && typeof localStorage !== 'undefined') {
        localStorage.setItem(getUserStorageKey('dailyWorkToolkit.sendWindowZones.v1'), JSON.stringify(zones));
      }
      if (activeTool && typeof activeTool.toolName === 'string' && typeof localStorage !== 'undefined') {
        localStorage.setItem(getUserStorageKey('dailyWorkToolkit.activeTool'), activeTool.toolName);
      }
    } catch (_) {
      // Fall back to local cache gracefully
    }
  }

  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      if (global.location && global.location.protocol === 'file:') {
        loginHidden = true;
        currentUser = null;
        return { loginHidden: true };
      }
      try {
        const res = await fetch('/api/auth/me', { credentials: 'same-origin' });
        if (!res.ok) {
          global.location.replace('/login.html');
          return null;
        }
        const data = await res.json();
        loginHidden = Boolean(data.loginHidden);
        if (loginHidden && !data.user) {
          currentUser = null;
          csrfToken = null;
          userPreferences = {};
          return { loginHidden: true };
        }
        currentUser = data.user;
        csrfToken = data.csrfToken;
        userPreferences = data.preferences || {};
        await hydrateModulesFromServer();
        return currentUser;
      } catch (_) {
        global.location.replace('/login.html');
        return null;
      }
    })();
    return initPromise;
  }

  function isLoginHidden() {
    return loginHidden;
  }

  function getUser() {
    return currentUser;
  }

  function getPreferences() {
    return userPreferences;
  }

  function getUserStorageKey(baseKey) {
    if (!currentUser || !currentUser.id) return baseKey;
    return `${baseKey}.u${currentUser.id}`;
  }

  async function loadUserModule(moduleName) {
    const res = await apiFetch(`/api/data/${encodeURIComponent(moduleName)}`);
    if (!res.ok) return null;
    const payload = await res.json();
    return payload.data ?? null;
  }

  async function saveUserModule(moduleName, data, title) {
    const res = await apiFetch(`/api/data/${encodeURIComponent(moduleName)}`, {
      method: 'PUT',
      body: JSON.stringify({ data, title }),
    });
    return res.ok;
  }

  async function logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch (_) {
      // Redirect regardless
    }
    currentUser = null;
    csrfToken = null;
    global.location.replace('/login.html');
  }

  async function changePassword(currentPassword, newPassword) {
    const res = await apiFetch('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to update password');
    }
    if (data.user) {
      currentUser = data.user;
    } else if (currentUser) {
      currentUser.mustChangePassword = false;
    }
    return data;
  }

  DailyToolkit.AuthClient = {
    init,
    isLoginHidden,
    getUser,
    getPreferences,
    getUserStorageKey,
    apiFetch,
    loadUserModule,
    saveUserModule,
    logout,
    changePassword,
  };
})(window);
