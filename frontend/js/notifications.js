// UniGram Notifications Module

async function loadNotifications() {
    const list = document.getElementById('notificationsList');
    if (!list) return;

    try {
        const res = await API.get('/notifications');
        const notifs = res.notifications;
        const unread = res.unread_count;

        // Update Nav Badges
        const badge = document.getElementById('notifBadge');
        const mobileDot = document.getElementById('mobileNotifDot');
        if (badge) {
            badge.textContent = unread;
            badge.style.display = unread > 0 ? 'inline-block' : 'none';
        }
        if (mobileDot) mobileDot.style.display = unread > 0 ? 'block' : 'none';

        if (!notifs.length) {
            list.innerHTML = `
                <div class="p-4 text-center text-muted">
                    <i class="fa-regular fa-bell" style="font-size: 2.5rem; margin-bottom: 12px; color: var(--text-subtle);"></i>
                    <p>No new notifications on campus yet.</p>
                </div>
            `;
            return;
        }

        list.innerHTML = notifs.map(n => {
            let icon = 'fa-bell text-primary';
            if (n.type === 'like') icon = 'fa-heart text-danger';
            if (n.type === 'comment' || n.type === 'reply') icon = 'fa-comment text-accent';
            if (n.type === 'follow') icon = 'fa-user-plus text-success';
            if (n.type === 'announcement') icon = 'fa-bullhorn text-warning';

            return `
                <div class="notification-item p-3 card mb-2 ${n.is_read ? '' : 'unread'}" style="display:flex; align-items:center; gap:12px; border-left: ${n.is_read ? '1px solid var(--border-color)' : '4px solid var(--primary)'};">
                    <img src="${n.actor_avatar || '/uploads/avatars/default.png'}" class="avatar-sm" onclick="navigateToProfileByUsername('${n.actor_username}')" style="cursor:pointer;">
                    <div style="flex:1;">
                        <p style="font-size:0.9rem; line-height:1.4;">${escapeHtml(n.message)}</p>
                        <span style="font-size:0.75rem; color:var(--text-subtle);">${formatTimeAgo(n.created_at)}</span>
                    </div>
                    <i class="fa-solid ${icon}"></i>
                </div>
            `;
        }).join('');
    } catch (err) {
        console.error('Error loading notifications:', err);
    }
}

async function markAllNotificationsRead() {
    try {
        await API.post('/notifications/read-all', {});
        showToast('All notifications marked as read.', 'success');
        await loadNotifications();
    } catch (err) {
        showToast(err.message, 'error');
    }
}
