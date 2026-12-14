(function () {
  'use strict';

  const pageWrapper = document.querySelector('.page-wrapper');
  const loginView = document.getElementById('loginView');
  const forcePasswordView = document.getElementById('forcePasswordView');
  const bootstrapView = document.getElementById('bootstrapView');

  const loginForm = document.getElementById('loginForm');
  const forcePwForm = document.getElementById('forcePwForm');
  const bootstrapForm = document.getElementById('bootstrapForm');

  const loginError = document.getElementById('loginError');
  const loginSuccess = document.getElementById('loginSuccess');
  const forcePwError = document.getElementById('forcePwError');
  const forcePwSuccess = document.getElementById('forcePwSuccess');
  const bootstrapError = document.getElementById('bootstrapError');

  const loginSubmitBtn = document.getElementById('loginSubmitBtn');
  const forcePwSubmitBtn = document.getElementById('forcePwSubmitBtn');
  const bootstrapSubmitBtn = document.getElementById('bootstrapSubmitBtn');

  const togglePwBtn = document.getElementById('togglePwBtn');
  const passwordInput = document.getElementById('passwordInput');
  const forgotPwBtn = document.getElementById('forgotPwBtn');
  const forgotModal = document.getElementById('forgotModal');
  const closeForgotModal = document.getElementById('closeForgotModal');
  const cancelForcePwBtn = document.getElementById('cancelForcePwBtn');

  let pendingTempPassword = '';
  let pendingCsrfToken = '';

  function showMessage(el, msg) {
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
  }

  function clearMessage(el) {
    if (!el) return;
    el.textContent = '';
    el.hidden = true;
  }

  function setLoading(btn, loading, labelText) {
    if (!btn) return;
    btn.disabled = loading;
    btn.classList.toggle('is-loading', loading);
    const label = btn.querySelector('.btn-label');
    if (label && labelText) label.textContent = labelText;
  }

  function redirectToWorkspace() {
    if (pageWrapper) pageWrapper.classList.add('is-redirecting');
    window.setTimeout(() => {
      window.location.replace('/');
    }, 280);
  }

  async function checkSetupAndSession() {
    try {
      const meRes = await fetch('/api/auth/me', { credentials: 'same-origin' });
      if (meRes.ok) {
        const meData = await meRes.json().catch(() => ({}));
        if (meData.user && meData.user.mustChangePassword) {
          // Session exists but password still must be changed on `/` guard or here
          window.location.replace('/');
          return;
        }
        window.location.replace('/');
        return;
      }
    } catch (_) {
      // Ignore network error during initial check
    }

    try {
      const res = await fetch('/api/auth/setup-status', { credentials: 'same-origin' });
      if (res.ok) {
        const data = await res.json();
        if (data.needsBootstrap) {
          loginView.hidden = true;
          bootstrapView.hidden = false;
        }
      }
    } catch (_) {
      // Keep default login view
    }
  }

  togglePwBtn?.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    togglePwBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    togglePwBtn.setAttribute('title', isPassword ? 'Hide password' : 'Show password');
    const openIcon = togglePwBtn.querySelector('.eye-open');
    const closedIcon = togglePwBtn.querySelector('.eye-closed');
    if (openIcon && closedIcon) {
      openIcon.hidden = isPassword;
      closedIcon.hidden = !isPassword;
    }
  });

  forgotPwBtn?.addEventListener('click', () => {
    forgotModal.hidden = false;
  });

  closeForgotModal?.addEventListener('click', () => {
    forgotModal.hidden = true;
  });

  forgotModal?.addEventListener('click', (e) => {
    if (e.target === forgotModal) forgotModal.hidden = true;
  });

  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage(loginError);
    clearMessage(loginSuccess);

    const username = document.getElementById('usernameInput').value.trim();
    const password = passwordInput.value;
    const rememberMe = document.getElementById('rememberMeInput').checked;

    if (!username || !password) {
      showMessage(loginError, 'Please enter both your User ID / Username and Password.');
      return;
    }

    setLoading(loginSubmitBtn, true, 'Signing in...');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ username, password, rememberMe }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage(loginError, data.error || 'Unable to sign in. Please check your credentials.');
        setLoading(loginSubmitBtn, false, 'Sign In');
        return;
      }

      if (data.user && data.user.mustChangePassword) {
        pendingTempPassword = password;
        pendingCsrfToken = data.csrfToken || '';
        passwordInput.value = '';
        loginView.hidden = true;
        forcePasswordView.hidden = false;
        setLoading(loginSubmitBtn, false, 'Sign In');
        document.getElementById('newPasswordInput')?.focus();
        return;
      }

      showMessage(loginSuccess, 'Signed in successfully. Opening your workspace...');
      setLoading(loginSubmitBtn, false, 'Redirecting...');
      redirectToWorkspace();
    } catch (_) {
      showMessage(loginError, 'Connection error. Please ensure the server is running.');
      setLoading(loginSubmitBtn, false, 'Sign In');
    }
  });

  forcePwForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage(forcePwError);
    clearMessage(forcePwSuccess);

    const newPassword = document.getElementById('newPasswordInput').value;
    const confirmPassword = document.getElementById('confirmPasswordInput').value;

    if (newPassword.length < 8) {
      showMessage(forcePwError, 'New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      showMessage(forcePwError, 'New passwords do not match. Please verify.');
      return;
    }
    if (newPassword === pendingTempPassword) {
      showMessage(forcePwError, 'Please choose a new password different from the temporary password.');
      return;
    }

    setLoading(forcePwSubmitBtn, true, 'Updating password...');
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': pendingCsrfToken,
        },
        credentials: 'same-origin',
        body: JSON.stringify({
          currentPassword: pendingTempPassword,
          newPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage(forcePwError, data.error || 'Could not update password.');
        setLoading(forcePwSubmitBtn, false, 'Save New Password & Continue');
        return;
      }

      pendingTempPassword = '';
      showMessage(forcePwSuccess, 'Password updated! Opening your workspace...');
      setLoading(forcePwSubmitBtn, false, 'Redirecting...');
      redirectToWorkspace();
    } catch (_) {
      showMessage(forcePwError, 'Connection error while updating password.');
      setLoading(forcePwSubmitBtn, false, 'Save New Password & Continue');
    }
  });

  cancelForcePwBtn?.addEventListener('click', async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: pendingCsrfToken ? { 'X-CSRF-Token': pendingCsrfToken } : {},
        credentials: 'same-origin',
      });
    } catch (_) {
      // Ignore logout failure
    }
    pendingTempPassword = '';
    pendingCsrfToken = '';
    forcePasswordView.hidden = true;
    loginView.hidden = false;
  });

  bootstrapForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearMessage(bootstrapError);

    const fullName = document.getElementById('bootFullName').value.trim();
    const username = document.getElementById('bootUsername').value.trim();
    const email = document.getElementById('bootEmail').value.trim();
    const password = document.getElementById('bootPassword').value;

    if (!fullName || !username || password.length < 8) {
      showMessage(bootstrapError, 'Full name, User ID, and a password of at least 8 characters are required.');
      return;
    }

    setLoading(bootstrapSubmitBtn, true, 'Initializing...');
    try {
      const res = await fetch('/api/auth/bootstrap-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ fullName, username, email, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showMessage(bootstrapError, data.error || 'Could not initialize admin account.');
        setLoading(bootstrapSubmitBtn, false, 'Initialize Workspace');
        return;
      }
      redirectToWorkspace();
    } catch (_) {
      showMessage(bootstrapError, 'Connection error. Please ensure the server is running.');
      setLoading(bootstrapSubmitBtn, false, 'Initialize Workspace');
    }
  });

  checkSetupAndSession();
})();
