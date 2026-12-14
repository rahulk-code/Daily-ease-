(function (global) {
  'use strict';

  const DailyToolkit = global.DailyToolkit || (global.DailyToolkit = {});

  let pendingResetUser = null;
  let pendingDeleteUser = null;
  let pendingRestorePayload = null;

  function notify(msg) {
    if (DailyToolkit.Utils && typeof DailyToolkit.Utils.showToast === 'function') {
      DailyToolkit.Utils.showToast(msg);
    }
  }

  function showCreateFeedback(msg, isSuccess = false) {
    const el = document.getElementById('admin-create-feedback');
    if (!el) return;
    el.textContent = msg;
    el.classList.toggle('success-banner', Boolean(isSuccess));
    el.hidden = false;
  }

  function clearCreateFeedback() {
    const el = document.getElementById('admin-create-feedback');
    if (!el) return;
    el.textContent = '';
    el.classList.remove('success-banner');
    el.hidden = true;
  }

  function formatDate(iso) {
    if (!iso) return 'Never';
    try {
      return new Date(iso).toLocaleString();
    } catch (_) {
      return iso;
    }
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function openResetModal(user) {
    pendingResetUser = user;
    const modal = document.getElementById('admin-reset-pw-modal');
    const targetEl = document.getElementById('admin-reset-target');
    const pwInput = document.getElementById('admin-reset-new-pw');
    const reqCheck = document.getElementById('admin-reset-require-change');
    if (targetEl) targetEl.textContent = `${user.fullName} (@${user.username})`;
    if (pwInput) pwInput.value = '';
    if (reqCheck) reqCheck.checked = true;
    if (modal) modal.hidden = false;
  }

  function openDeleteModal(user) {
    pendingDeleteUser = user;
    const modal = document.getElementById('admin-delete-user-modal');
    const targetEl = document.getElementById('admin-delete-target');
    if (targetEl) targetEl.textContent = `${user.fullName} (@${user.username})`;
    if (modal) modal.hidden = false;
  }

  async function loadUsers() {
    const Auth = DailyToolkit.AuthClient;
    const tbody = document.getElementById('admin-users-tbody');
    const countEl = document.getElementById('admin-user-count');
    if (!tbody || !Auth) return;

    const me = Auth.getUser();
    if (!me || me.role !== 'Admin' || me.mustChangePassword) return;

    const res = await Auth.apiFetch('/api/admin/users');
    if (!res.ok) return;
    const { users } = await res.json();

    if (countEl) countEl.textContent = `${users.length} user${users.length === 1 ? '' : 's'}`;
    tbody.innerHTML = '';

    users.forEach((u) => {
      const tr = document.createElement('tr');
      const isSelf = me && me.id === u.id;

      tr.innerHTML = `
        <td class="mono-num"><strong>${escapeHtml(u.username)}</strong>${u.mustChangePassword ? ' <span class="temp-pw-badge">Temp PW</span>' : ''}</td>
        <td>${escapeHtml(u.fullName)}</td>
        <td>${escapeHtml(u.role)}</td>
        <td><span class="${u.isActive ? 'status-pill-active' : 'status-pill-inactive'}">${u.isActive ? 'Active' : 'Inactive'}</span></td>
        <td>${escapeHtml(formatDate(u.createdAt))}</td>
        <td>${escapeHtml(formatDate(u.lastLogin))}</td>
        <td class="admin-actions-cell"></td>
      `;

      const actionsCell = tr.querySelector('.admin-actions-cell');

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'btn btn-secondary btn-xs';
      resetBtn.textContent = 'Reset PW';
      resetBtn.addEventListener('click', () => openResetModal(u));
      actionsCell.appendChild(resetBtn);

      if (!isSelf) {
        const toggleBtn = document.createElement('button');
        toggleBtn.type = 'button';
        toggleBtn.className = 'btn btn-secondary btn-xs';
        toggleBtn.textContent = u.isActive ? 'Deactivate' : 'Activate';
        toggleBtn.addEventListener('click', async () => {
          const r = await Auth.apiFetch(`/api/admin/users/${u.id}/status`, {
            method: 'PATCH',
            body: JSON.stringify({ isActive: !u.isActive }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) {
            notify(u.isActive ? 'User deactivated' : 'User activated');
            loadUsers();
          } else {
            notify(d.error || 'Failed to update status');
          }
        });
        actionsCell.appendChild(toggleBtn);

        const roleBtn = document.createElement('button');
        roleBtn.type = 'button';
        roleBtn.className = 'btn btn-secondary btn-xs';
        roleBtn.textContent = u.role === 'Admin' ? 'Make User' : 'Make Admin';
        roleBtn.addEventListener('click', async () => {
          const nextRole = u.role === 'Admin' ? 'User' : 'Admin';
          const r = await Auth.apiFetch(`/api/admin/users/${u.id}/role`, {
            method: 'PATCH',
            body: JSON.stringify({ role: nextRole }),
          });
          const d = await r.json().catch(() => ({}));
          if (r.ok) {
            notify(`Role updated to ${nextRole}`);
            loadUsers();
          } else {
            notify(d.error || 'Failed to update role');
          }
        });
        actionsCell.appendChild(roleBtn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-secondary btn-xs';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', () => openDeleteModal(u));
        actionsCell.appendChild(delBtn);
      }

      tbody.appendChild(tr);
    });
  }

  function init() {
    const Auth = DailyToolkit.AuthClient;
    const user = Auth?.getUser();
    if (!user || user.role !== 'Admin') return;

    const createForm = document.getElementById('admin-create-user-form');
    const createBtn = document.getElementById('admin-create-submit-btn');
    const backupBtn = document.getElementById('admin-backup-btn');
    const restoreFileInput = document.getElementById('admin-restore-file-input');
    const confirmRestoreBtn = document.getElementById('admin-confirm-restore-btn');
    const resetForm = document.getElementById('admin-reset-pw-form');
    const confirmDeleteBtn = document.getElementById('admin-confirm-delete-btn');

    createForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearCreateFeedback();

      const fullName = document.getElementById('admin-new-fullname').value.trim();
      const username = document.getElementById('admin-new-username').value.trim();
      const email = document.getElementById('admin-new-email').value.trim();
      const role = document.getElementById('admin-new-role').value;
      const password = document.getElementById('admin-new-password').value;

      if (!fullName || fullName.length < 2) {
        showCreateFeedback('Please enter the employee full name (at least 2 characters).');
        return;
      }
      if (!/^[a-zA-Z0-9._-]{2,32}$/.test(username)) {
        showCreateFeedback('User ID must be 2–32 characters (letters, numbers, ., _, -).');
        return;
      }
      if (password.length < 8) {
        showCreateFeedback('Initial password must be at least 8 characters long.');
        return;
      }

      if (createBtn) {
        createBtn.disabled = true;
        createBtn.textContent = 'Creating...';
      }

      try {
        const res = await Auth.apiFetch('/api/admin/users', {
          method: 'POST',
          body: JSON.stringify({ fullName, username, email, role, password }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const msg = data.error || 'Failed to create user';
          showCreateFeedback(msg);
          notify(msg);
          return;
        }
        createForm.reset();
        showCreateFeedback(`Created account "${data.user.username}" (${data.user.role}).`, true);
        notify(`Created user ${data.user.username}`);
        await loadUsers();
      } catch (err) {
        const msg = err?.message || 'Network error while creating user.';
        showCreateFeedback(msg);
        notify(msg);
      } finally {
        if (createBtn) {
          createBtn.disabled = false;
          createBtn.textContent = 'Create User';
        }
      }
    });

    resetForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!pendingResetUser) return;
      const newPassword = document.getElementById('admin-reset-new-pw').value;
      const requirePasswordChange = Boolean(document.getElementById('admin-reset-require-change')?.checked);
      const res = await Auth.apiFetch(`/api/admin/users/${pendingResetUser.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ newPassword, requirePasswordChange }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(d.error || 'Failed to reset password');
        return;
      }
      document.getElementById('admin-reset-pw-modal').hidden = true;
      pendingResetUser = null;
      notify('Password reset successfully');
      loadUsers();
    });

    confirmDeleteBtn?.addEventListener('click', async () => {
      if (!pendingDeleteUser) return;
      const res = await Auth.apiFetch(`/api/admin/users/${pendingDeleteUser.id}`, { method: 'DELETE' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(d.error || 'Failed to delete user');
        return;
      }
      document.getElementById('admin-delete-user-modal').hidden = true;
      pendingDeleteUser = null;
      notify('User deleted');
      loadUsers();
    });

    backupBtn?.addEventListener('click', async () => {
      const res = await Auth.apiFetch('/api/admin/backup', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      notify(res.ok ? `Backup saved: ${data.filename || 'ok'}` : (data.error || 'Backup failed'));
      if (res.ok) loadBackups();
    });

    restoreFileInput?.addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const snap = parsed.snapshot || parsed;
        if (!snap || !snap.data || !Array.isArray(snap.data.users)) {
          throw new Error('Invalid backup JSON format.');
        }
        pendingRestorePayload = parsed;
        const usersLen = snap.data.users.length;
        const dataLen = (snap.data.user_saved_data || []).length;
        document.getElementById('admin-restore-filename').textContent = file.name;
        document.getElementById('admin-restore-summary').textContent = `${usersLen} users, ${dataLen} workspace items`;
        document.getElementById('admin-restore-confirm-check').checked = false;
        document.getElementById('admin-restore-modal').hidden = false;
      } catch (err) {
        notify(err?.message || 'Invalid backup file');
      } finally {
        restoreFileInput.value = '';
      }
    });

    confirmRestoreBtn?.addEventListener('click', async () => {
      if (!pendingRestorePayload) return;
      const checked = Boolean(document.getElementById('admin-restore-confirm-check')?.checked);
      if (!checked) {
        notify('Please confirm database replacement before restoring.');
        return;
      }
      confirmRestoreBtn.disabled = true;
      confirmRestoreBtn.textContent = 'Restoring...';
      try {
        const res = await Auth.apiFetch('/api/admin/backups/restore', {
          method: 'POST',
          body: JSON.stringify({ backup: pendingRestorePayload, confirmOverwrite: true }),
        });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          notify(d.error || 'Restore failed');
          return;
        }
        document.getElementById('admin-restore-modal').hidden = true;
        pendingRestorePayload = null;
        notify(`Restored ${d.restoredCounts?.users || 0} users. Signing out to refresh session...`);
        setTimeout(() => Auth.logout(), 1200);
      } finally {
        confirmRestoreBtn.disabled = false;
        confirmRestoreBtn.textContent = 'Restore Database';
      }
    });

    if (!user.mustChangePassword) {
      loadUsers();
      loadBackups();
    }
  }

  async function loadBackups() {
    const Auth = DailyToolkit.AuthClient;
    const tbody = document.getElementById('admin-backups-tbody');
    const countEl = document.getElementById('admin-backup-count');
    if (!tbody || !Auth) return;

    const res = await Auth.apiFetch('/api/admin/backups');
    if (!res.ok) return;
    const { backups } = await res.json();

    if (countEl) countEl.textContent = `${backups.length} snapshot${backups.length === 1 ? '' : 's'}`;
    tbody.innerHTML = '';

    if (backups.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:#78716c;">No snapshots recorded yet. Click "Backup Database" above.</td></tr>';
      return;
    }

    backups.forEach((b) => {
      const tr = document.createElement('tr');
      const usersCount = b.rowCounts?.users ?? 0;
      const dataCount = b.rowCounts?.user_saved_data ?? 0;
      tr.innerHTML = `
        <td class="mono-num">${escapeHtml(b.filename)}</td>
        <td>${escapeHtml(b.backupType)}</td>
        <td class="mono-num">${usersCount} users / ${dataCount} items</td>
        <td>${escapeHtml(formatDate(b.createdAt))}</td>
        <td></td>
      `;
      const dlLink = document.createElement('a');
      dlLink.href = `/api/admin/backups/${b.id}/download`;
      dlLink.className = 'btn btn-secondary btn-xs';
      dlLink.textContent = 'Download JSON';
      tr.lastElementChild.appendChild(dlLink);
      tbody.appendChild(tr);
    });
  }

  DailyToolkit.Admin = { init, loadUsers, loadBackups };
})(window);
