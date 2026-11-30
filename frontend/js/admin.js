// UniGram Admin Console & Moderation Desk Controller

let adminUsersList = [];

async function loadAdminDashboard() {
    await loadAdminKpis();
    await switchAdminTab(State.activeAdminTab || 'users');
}

async function loadAdminKpis() {
    try {
        const res = await API.get('/admin/stats');
        const kpis = res.kpis;
        
        document.getElementById('kpiTotalUsers').textContent = kpis.total_users;
        document.getElementById('kpiActiveToday').textContent = kpis.active_today;
        document.getElementById('kpiTotalPosts').textContent = kpis.total_posts;
        document.getElementById('kpiPendingReports').textContent = kpis.pending_reports;
        
        const modBadge = document.getElementById('modPendingBadge');
        if (modBadge) {
            modBadge.textContent = kpis.pending_reports;
            modBadge.style.display = kpis.pending_reports > 0 ? 'inline-block' : 'none';
        }
    } catch (err) {
        console.error('Error loading admin stats:', err);
    }
}

async function switchAdminTab(tab) {
    State.activeAdminTab = tab;
    document.querySelectorAll('.admin-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-admintab') === tab);
    });

    document.getElementById('adminTabUsers').style.display = (tab === 'users') ? 'block' : 'none';
    document.getElementById('adminTabDomains').style.display = (tab === 'domains') ? 'block' : 'none';
    document.getElementById('adminTabSettings').style.display = (tab === 'settings') ? 'block' : 'none';
    document.getElementById('adminTabAudit').style.display = (tab === 'audit') ? 'block' : 'none';

    if (tab === 'users') await loadAdminUsers();
    if (tab === 'domains') await loadAdminDomains();
    if (tab === 'settings') await loadAdminSettings();
    if (tab === 'audit') await loadAdminAuditLogs();
}

// 1. User Management
async function loadAdminUsers() {
    const tbody = document.getElementById('adminUsersTableBody');
    tbody.innerHTML = '<tr><td colspan="6" class="text-center p-3">Loading users...</td></tr>';

    try {
        const role = document.getElementById('adminRoleFilter').value;
        const search = document.getElementById('adminUserSearch').value.trim();
        const res = await API.get(`/admin/users?role=${role}&search=${encodeURIComponent(search)}`);
        adminUsersList = res.users;

        if (!adminUsersList.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center p-3 text-muted">No users found.</td></tr>';
            return;
        }

        tbody.innerHTML = adminUsersList.map(u => {
            let statusBadge = '<span class="status-badge active">Active</span>';
            if (u.is_banned) statusBadge = '<span class="status-badge banned">Banned</span>';
            else if (u.is_suspended) statusBadge = '<span class="status-badge suspended">Suspended</span>';

            return `
                <tr>
                    <td>
                        <div class="user-table-cell">
                            <img src="${u.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">
                            <div>
                                <div class="user-table-name">${escapeHtml(u.full_name)}</div>
                                <div class="user-table-handle">@${u.username}</div>
                            </div>
                        </div>
                    </td>
                    <td><code>${escapeHtml(u.email)}</code></td>
                    <td>${escapeHtml(u.department)} • ${escapeHtml(u.year)}</td>
                    <td>
                        <select class="select-sm" onchange="changeUserRole(${u.id}, this.value)">
                            <option value="student" ${u.role === 'student' ? 'selected' : ''}>Student</option>
                            <option value="moderator" ${u.role === 'moderator' ? 'selected' : ''}>Moderator</option>
                            <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin</option>
                            <option value="super_admin" ${u.role === 'super_admin' ? 'selected' : ''}>Super Admin</option>
                        </select>
                    </td>
                    <td>${statusBadge}</td>
                    <td>
                        <div style="display:flex; gap:6px;">
                            ${u.is_suspended ? 
                                `<button class="btn btn-secondary btn-sm" onclick="toggleUserSuspension(${u.id}, 0)">Reactivate</button>` :
                                `<button class="btn btn-secondary btn-sm text-warning" onclick="toggleUserSuspension(${u.id}, 1)">Suspend</button>`
                            }
                            ${u.is_banned ?
                                `<button class="btn btn-secondary btn-sm" onclick="toggleUserBan(${u.id}, 0)">Unban</button>` :
                                `<button class="btn btn-secondary btn-sm text-danger" onclick="toggleUserBan(${u.id}, 1)">Ban</button>`
                            }
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="6" class="text-danger p-3">${err.message}</td></tr>`;
    }
}

function searchAdminUsers(e) {
    loadAdminUsers();
}

function filterAdminUsers() {
    loadAdminUsers();
}

async function changeUserRole(userId, newRole) {
    try {
        const fd = new FormData();
        fd.append('role', newRole);
        fd.append('reason', `Role changed to ${newRole}`);
        await API.put(`/admin/users/${userId}`, fd);
        showToast(`User role updated to ${newRole}.`, 'success');
        await loadAdminUsers();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function toggleUserSuspension(userId, isSuspended) {
    const reason = prompt(isSuspended ? 'Reason for temporary suspension:' : 'Reason for reactivation:') || 'Administrative action';
    try {
        const fd = new FormData();
        fd.append('is_suspended', isSuspended);
        fd.append('reason', reason);
        await API.put(`/admin/users/${userId}`, fd);
        showToast(isSuspended ? 'User account suspended.' : 'User account reactivated.', 'info');
        await loadAdminUsers();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function toggleUserBan(userId, isBanned) {
    if (isBanned && !confirm('Are you sure you want to permanently ban this university account?')) return;
    try {
        const fd = new FormData();
        fd.append('is_banned', isBanned);
        fd.append('reason', isBanned ? 'Permanent ban issued' : 'Ban revoked');
        await API.put(`/admin/users/${userId}`, fd);
        showToast(isBanned ? 'User banned from platform.' : 'Ban revoked.', 'info');
        await loadAdminUsers();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// 2. Allowed University Domains
async function loadAdminDomains() {
    const container = document.getElementById('adminDomainsList');
    if (!container) return;

    try {
        const res = await API.get('/admin/domains');
        const domains = res.domains;

        if (!domains.length) {
            container.innerHTML = '<p class="text-muted p-3">No allowed domains configured.</p>';
            return;
        }

        container.innerHTML = domains.map(d => `
            <div class="domain-card-item">
                <div>
                    <span class="domain-tag">@${d.domain}</span>
                    <p class="text-muted" style="font-size:0.85rem; margin-top:2px;">${escapeHtml(d.university_name)}</p>
                </div>
                <button class="btn btn-danger btn-sm" onclick="deleteAllowedDomain(${d.id})">
                    <i class="fa-solid fa-trash"></i> Remove
                </button>
            </div>
        `).join('');
    } catch (err) {
        container.innerHTML = `<p class="text-danger p-3">${err.message}</p>`;
    }
}

function openAddDomainModal() {
    document.getElementById('newDomainName').value = '';
    document.getElementById('newDomainUni').value = '';
    openModal('addDomainModal');
}

async function handleAddDomainSubmit(e) {
    e.preventDefault();
    const payload = {
        domain: document.getElementById('newDomainName').value.trim(),
        university_name: document.getElementById('newDomainUni').value.trim()
    };

    try {
        const res = await API.post('/admin/domains', payload);
        showToast(res.message, 'success');
        closeModal('addDomainModal');
        await loadAdminDomains();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function deleteAllowedDomain(domainId) {
    if (!confirm('Remove this email domain from allowed university registrations?')) return;
    try {
        const res = await API.delete(`/admin/domains/${domainId}`);
        showToast(res.message, 'info');
        await loadAdminDomains();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// 3. University Settings
async function loadAdminSettings() {
    try {
        const res = await API.get('/admin/settings');
        const s = res.settings;

        if (s.university_name) document.getElementById('settingUniName').value = s.university_name;
        if (s.campus_location) document.getElementById('settingCampusLoc').value = s.campus_location;
        if (s.registration_enabled) document.getElementById('settingRegEnabled').value = s.registration_enabled;
        if (s.require_email_verification) document.getElementById('settingOtpRequired').value = s.require_email_verification;
    } catch (err) {
        console.error('Error loading settings:', err);
    }
}

async function saveUniversitySettings(e) {
    e.preventDefault();
    const payload = {
        university_name: document.getElementById('settingUniName').value.trim(),
        campus_location: document.getElementById('settingCampusLoc').value.trim(),
        registration_enabled: document.getElementById('settingRegEnabled').value,
        require_email_verification: document.getElementById('settingOtpRequired').value
    };

    try {
        const res = await API.put('/admin/settings', payload);
        showToast(res.message, 'success');
        
        // Update sidebar brand name live
        const brandSub = document.getElementById('sidebarCampusName');
        if (brandSub) brandSub.textContent = payload.university_name;
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// 4. Audit Logs
async function loadAdminAuditLogs() {
    const tbody = document.getElementById('adminAuditTableBody');
    if (!tbody) return;

    try {
        const res = await API.get('/admin/audit-logs');
        const logs = res.logs;

        if (!logs.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center p-3 text-muted">No audit logs recorded yet.</td></tr>';
            return;
        }

        tbody.innerHTML = logs.map(l => `
            <tr>
                <td style="font-size:0.8rem; color:var(--text-subtle);">${l.created_at}</td>
                <td><strong>${escapeHtml(l.admin_name)}</strong> (@${l.admin_username})</td>
                <td><code>${escapeHtml(l.action)}</code></td>
                <td>${escapeHtml(l.target_type)} #${l.target_id}</td>
                <td>
                    <div>${escapeHtml(l.reason || '-')}</div>
                    <small class="text-muted">${escapeHtml(l.details || '')}</small>
                </td>
            </tr>
        `).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="5" class="text-danger p-3">${err.message}</td></tr>`;
    }
}

// 5. Moderation Reports Desk
async function loadModerationReports(statusFilter = 'pending') {
    const container = document.getElementById('moderationReportsContainer');
    if (!container) return;

    document.querySelectorAll('[data-modstatus]').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-modstatus') === statusFilter);
    });

    try {
        const res = await API.get(`/moderation/reports?status_filter=${statusFilter}`);
        const reports = res.reports;

        if (!reports.length) {
            container.innerHTML = `
                <div class="card p-4 text-center" style="padding: 40px 20px;">
                    <i class="fa-solid fa-shield-check text-success" style="font-size: 3rem; margin-bottom: 12px;"></i>
                    <h3>No Reports in this Queue</h3>
                    <p class="text-muted">The campus community is safe and all flags have been processed.</p>
                </div>
            `;
            return;
        }

        container.innerHTML = reports.map(r => `
            <div class="card report-card ${r.status === 'resolved' ? 'resolved' : ''}">
                <div class="report-header">
                    <div>
                        <span class="report-reason-badge">${r.reason}</span>
                        <span class="text-muted" style="font-size:0.82rem; margin-left:8px;">Report #${r.id} • ${formatTimeAgo(r.created_at)}</span>
                    </div>
                    <span class="badge ${r.status === 'resolved' ? 'badge-verified' : 'bg-warning'}">${r.status.toUpperCase()}</span>
                </div>

                <div style="font-size:0.88rem; margin:8px 0;">
                    <strong>Reporter:</strong> ${escapeHtml(r.reporter_name)} (@${r.reporter_username}) |
                    <strong>Reported Target:</strong> ${r.content_type.toUpperCase()} #${r.content_id}
                </div>

                ${r.details ? `<p class="text-muted" style="font-size:0.85rem; font-style:italic;">"${escapeHtml(r.details)}"</p>` : ''}

                ${r.content_preview ? `
                    <div class="report-content-preview-box">
                        <strong>Preview of Content:</strong><br>
                        ${escapeHtml(r.content_preview.caption || r.content_preview.content || '[Content removed]')}
                    </div>
                ` : ''}

                <div class="report-actions-row">
                    <div style="display:flex; gap:6px;">
                        ${r.content_type === 'post' ? `<button class="btn btn-danger btn-sm" onclick="executeModAction('delete_post', ${r.content_id}, 'Violation of campus rules')"><i class="fa-solid fa-trash"></i> Delete Post</button>` : ''}
                        ${r.content_type === 'comment' ? `<button class="btn btn-danger btn-sm" onclick="executeModAction('delete_comment', ${r.content_id}, 'Inappropriate comment')"><i class="fa-solid fa-trash"></i> Delete Comment</button>` : ''}
                        ${r.reported_user_id ? `<button class="btn btn-secondary btn-sm text-warning" onclick="executeModAction('warn_user', ${r.reported_user_id}, 'Received community warning regarding content violations.')"><i class="fa-solid fa-triangle-exclamation"></i> Warn Student</button>` : ''}
                    </div>

                    <div style="display:flex; gap:6px;">
                        <button class="btn btn-secondary btn-sm" onclick="updateReportStatus(${r.id}, 'dismissed')">Dismiss</button>
                        <button class="btn btn-primary btn-sm" onclick="updateReportStatus(${r.id}, 'resolved')"><i class="fa-solid fa-check"></i> Mark Resolved</button>
                    </div>
                </div>
            </div>
        `).join('');

    } catch (err) {
        container.innerHTML = `<p class="text-danger p-3">${err.message}</p>`;
    }
}

async function updateReportStatus(reportId, newStatus) {
    const notes = prompt(`Resolution notes for report #${reportId}:`) || '';
    try {
        const fd = new FormData();
        fd.append('status', newStatus);
        fd.append('notes', notes);
        await API.put(`/moderation/reports/${reportId}`, fd);
        showToast(`Report #${reportId} marked as ${newStatus}.`, 'success');
        await loadModerationReports('pending');
        await loadAdminKpis();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function executeModAction(actionType, targetId, reason) {
    if (!confirm(`Execute moderation action: ${actionType} on target #${targetId}?`)) return;
    try {
        const fd = new FormData();
        fd.append('action_type', actionType);
        fd.append('target_id', targetId);
        fd.append('reason', reason);
        const res = await API.post('/moderation/action', fd);
        showToast(res.message, 'success');
        await loadModerationReports('pending');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Global Report Modal
function openReportModal(contentType, contentId, reportedUserId = null) {
    document.getElementById('reportContentType').value = contentType;
    document.getElementById('reportContentId').value = contentId;
    document.getElementById('reportReportedUserId').value = reportedUserId || '';
    document.getElementById('reportDetails').value = '';
    openModal('reportModal');
}

async function handleReportSubmit(e) {
    e.preventDefault();
    const payload = {
        content_type: document.getElementById('reportContentType').value,
        content_id: parseInt(document.getElementById('reportContentId').value),
        reported_user_id: document.getElementById('reportReportedUserId').value ? parseInt(document.getElementById('reportReportedUserId').value) : null,
        reason: document.getElementById('reportReason').value,
        details: document.getElementById('reportDetails').value.trim()
    };

    try {
        const res = await API.post('/reports', payload);
        showToast(res.message, 'success');
        closeModal('reportModal');
    } catch (err) {
        showToast(err.message, 'error');
    }
}
