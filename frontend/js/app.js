// UniGram Main Application Router & Bootstrap

let activeCommentsPostId = null;

// Application Initialization
document.addEventListener('DOMContentLoaded', async () => {
    initTheme();
    await checkAuthentication();
});

// Theme Management
function initTheme() {
    const savedTheme = localStorage.getItem('unigram_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcons(savedTheme);
}

function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = (current === 'dark') ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('unigram_theme', next);
    updateThemeIcons(next);
}

function updateThemeIcons(theme) {
    const isDark = (theme === 'dark');
    const dropdownIcon = document.getElementById('themeDropdownIcon');
    const mobileIcon = document.getElementById('mobileThemeIcon');

    if (dropdownIcon) dropdownIcon.className = `fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
    if (mobileIcon) mobileIcon.className = `fa-solid ${isDark ? 'fa-sun' : 'fa-moon'}`;
}

// Authentication Check
async function checkAuthentication() {
    const token = API.getToken();
    const hash = window.location.hash.toLowerCase();
    if (!token) {
        openModal('authModal');
        if (hash === '#signup' || hash === '#register') {
            switchAuthTab('register');
        } else {
            switchAuthTab('login');
        }
        return;
    }

    try {
        const user = await API.get('/auth/me');
        State.setCurrentUser(user);
        await bootstrapApp();
    } catch (err) {
        API.setToken(null);
        openModal('authModal');
        if (hash === '#signup' || hash === '#register') {
            switchAuthTab('register');
        } else {
            switchAuthTab('login');
        }
    }
}

// Bootstrap Main Views and Widgets
async function bootstrapApp() {
    // Determine initial route from hash
    const hash = window.location.hash.replace('#', '') || 'feed';
    if (hash.startsWith('profile_')) {
        const username = hash.replace('profile_', '');
        navigateTo('profile', username);
    } else {
        navigateTo(hash);
    }

    // Load background data & widgets
    await loadStories();
    await loadSuggestedStudentsWidget();
    await loadTrendingTagsWidget();
    await loadNotifications();
    await loadConversationsList();

    // Start background sync timer for badges (every 15s)
    if (State.pollInterval) clearInterval(State.pollInterval);
    State.pollInterval = setInterval(async () => {
        if (State.currentUser) {
            await loadNotifications();
            await loadConversationsList();
        }
    }, 15000);
}

// Global View Navigation Router
function navigateTo(viewName, param = null) {
    State.activeView = viewName;

    // Update View DOM active classes
    document.querySelectorAll('.app-view').forEach(el => {
        el.classList.remove('active');
    });

    const targetView = document.getElementById(`view-${viewName}`);
    if (targetView) targetView.classList.add('active');

    // Update Nav Link Active States
    document.querySelectorAll('.nav-item').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-view') === viewName);
    });
    document.querySelectorAll('.mobile-nav-item').forEach(el => {
        el.classList.toggle('active', el.getAttribute('data-view') === viewName);
    });

    // View specific data fetching
    if (viewName === 'feed') {
        loadFeedPosts(State.activeFeedTab || 'all');
        loadStories();
    } else if (viewName === 'discover') {
        performSearch();
    } else if (viewName === 'messages') {
        loadConversationsList();
    } else if (viewName === 'notifications') {
        loadNotifications();
    } else if (viewName === 'events') {
        if (typeof switchEventsSubTab === 'function') {
            switchEventsSubTab('events');
        } else if (typeof loadCampusEvents === 'function') {
            loadCampusEvents('All');
        }
    } else if (viewName === 'clubs') {
        State.activeView = 'events';
        const targetView = document.getElementById('view-events');
        if (targetView) targetView.classList.add('active');
        if (typeof switchEventsSubTab === 'function') switchEventsSubTab('clubs');
    } else if (viewName === 'profile') {
        const target = param || (State.currentUser ? State.currentUser.username : 'me');
        loadUserProfile(target);
    } else if (viewName === 'moderation') {
        loadModerationReports('pending');
    } else if (viewName === 'admin') {
        loadAdminDashboard();
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function navigateToProfileByUsername(username) {
    navigateTo('profile', username);
}

function openDemoSwitcherModal() {
    openModal('demoSwitcherModal');
}

// Right Column Instagram-Style Suggestions Widget (matching screenshot)
async function loadSuggestedStudentsWidget() {
    const list = document.getElementById('widgetSuggestedList');
    if (!list) return;

    try {
        const users = await API.get('/users/suggested?limit=5');
        if (!users.length) {
            list.innerHTML = '<p class="text-muted" style="font-size:0.8rem; padding: 6px 0;">No suggestions right now.</p>';
            return;
        }

        list.innerHTML = users.map(u => `
            <div class="ig-suggestion-row">
                <div class="ig-suggestion-info" onclick="navigateToProfileByUsername('${u.username}')">
                    <img src="${u.avatar || '/uploads/avatars/default.png'}" class="ig-suggestion-avatar" alt="${escapeHtml(u.username)}">
                    <div class="ig-suggestion-meta">
                        <span class="ig-suggestion-name">${escapeHtml(u.username)}</span>
                        <span class="ig-suggestion-sub">Suggested for you</span>
                    </div>
                </div>
                <button class="ig-follow-link-btn" onclick="handleWidgetFollowToggle(${u.id}, this)">
                    Follow
                </button>
            </div>
        `).join('');
    } catch (err) {
        console.error('Error loading suggested users widget:', err);
    }
}

async function handleWidgetFollowToggle(userId, btn) {
    const isCurrentlyFollowing = btn.classList.contains('following');
    const nextState = !isCurrentlyFollowing;
    btn.textContent = nextState ? 'Following' : 'Follow';
    btn.classList.toggle('following', nextState);

    try {
        const res = await API.post(`/users/${userId}/follow`, {});
        const isFollowing = (res.following === true);
        btn.textContent = isFollowing ? 'Following' : 'Follow';
        btn.classList.toggle('following', isFollowing);
        showToast(res.message || (isFollowing ? 'Following user' : 'Unfollowed'), 'info');
    } catch (err) {
        // Revert on error
        btn.textContent = isCurrentlyFollowing ? 'Following' : 'Follow';
        btn.classList.toggle('following', isCurrentlyFollowing);
        showToast(err.message, 'error');
    }
}

async function loadTrendingTagsWidget() {
    const wrap = document.getElementById('widgetTrendingTags');
    if (!wrap) return;

    try {
        const res = await API.get('/discover/trending');
        const tags = res.trending_tags || [];
        if (!tags.length) {
            wrap.innerHTML = '<span class="text-muted" style="font-size:0.8rem;">#CampusLife #Apex2026 #Hackathon</span>';
            return;
        }

        wrap.innerHTML = tags.map(t => `
            <span class="trending-tag-pill" onclick="searchHashtag('${t.tag}')">
                #${t.tag} <small class="text-muted">(${t.count})</small>
            </span>
        `).join('');
    } catch (err) {
        console.error('Error loading trending tags:', err);
    }
}

// Modal Management Helpers
function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
    }
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.style.display = 'none';
        document.body.style.overflow = 'auto';
    }
}

// User Dropdown in Sidebar
function toggleUserDropdown(e) {
    e.stopPropagation();
    const menu = document.getElementById('userDropdownMenu');
    if (menu) menu.classList.toggle('show');
}

function closeUserDropdown() {
    const menu = document.getElementById('userDropdownMenu');
    if (menu) menu.classList.remove('show');
}

document.addEventListener('click', (e) => {
    if (!e.target.closest('#sidebarUserPill') && !e.target.closest('#userDropdownMenu')) {
        closeUserDropdown();
    }
});

// Comments Modal Handlers
async function openCommentsModal(postId) {
    activeCommentsPostId = postId;
    const body = document.getElementById('commentsModalBody');
    body.innerHTML = '<div class="spinner text-center p-4"></div>';
    openModal('commentsModal');

    try {
        const res = await API.get(`/posts/${postId}/comments`);
        const comments = res.comments;

        if (!comments.length) {
            body.innerHTML = '<p class="text-muted p-4 text-center">No comments yet. Start the campus conversation!</p>';
            return;
        }

        body.innerHTML = comments.map(c => `
            <div class="comment-row mb-3" style="display:flex; gap:10px;">
                <img src="${c.avatar || '/uploads/avatars/default.png'}" class="avatar-sm" onclick="closeModal('commentsModal'); navigateToProfileByUsername('${c.username}')" style="cursor:pointer;">
                <div style="flex:1;">
                    <div style="background:var(--bg-card-subtle); padding:10px 14px; border-radius:var(--radius-md);">
                        <strong style="font-size:0.88rem; cursor:pointer;" onclick="closeModal('commentsModal'); navigateToProfileByUsername('${c.username}')">${c.full_name}</strong>
                        <p style="font-size:0.9rem; margin-top:4px; line-height:1.4;">${escapeHtml(c.content)}</p>
                    </div>
                    <div style="display:flex; gap:12px; font-size:0.75rem; color:var(--text-subtle); margin-top:4px; margin-left:6px;">
                        <span>${formatTimeAgo(c.created_at)}</span>
                        <a href="javascript:void(0)" onclick="replyToComment(${c.id}, '${c.username}')">Reply</a>
                    </div>

                    ${c.replies && c.replies.length > 0 ? `
                        <div class="comment-replies" style="margin-left: 20px; margin-top: 10px; border-left: 2px solid var(--border-color); padding-left: 12px;">
                            ${c.replies.map(r => `
                                <div class="comment-row mb-2" style="display:flex; gap:8px;">
                                    <img src="${r.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">
                                    <div style="background:var(--bg-card-subtle); padding:8px 12px; border-radius:var(--radius-md); flex:1;">
                                        <strong style="font-size:0.84rem;">${r.full_name}</strong>
                                        <p style="font-size:0.86rem; margin-top:2px;">${escapeHtml(r.content)}</p>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            </div>
        `).join('');

    } catch (err) {
        body.innerHTML = `<p class="text-danger p-3">${err.message}</p>`;
    }
}

async function submitModalComment() {
    if (!activeCommentsPostId) return;
    const input = document.getElementById('commentInputModal');
    const content = input.value.trim();
    if (!content) return;

    try {
        await API.post(`/posts/${activeCommentsPostId}/comments`, { content });
        input.value = '';
        showToast('Comment posted.', 'success');
        await openCommentsModal(activeCommentsPostId);
        await loadFeedPosts(State.activeFeedTab);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function handleCommentInputKeyDown(e) {
    if (e.key === 'Enter') {
        submitModalComment();
    }
}

function replyToComment(parentId, username) {
    const input = document.getElementById('commentInputModal');
    input.value = `@${username} `;
    input.focus();
}

// Settings Modal
function openSettingsModal() {
    const u = State.currentUser;
    if (u) {
        document.getElementById('settingShowOnline').checked = Boolean(u.show_online_status);
        document.getElementById('settingAccountPrivate').checked = Boolean(u.is_private);
        document.getElementById('settingAllowMessages').value = u.allow_messages_from || 'everyone';
    }
    openModal('settingsModal');
}

async function savePrivacySettings() {
    const payload = {
        show_online_status: document.getElementById('settingShowOnline').checked ? 1 : 0,
        is_private: document.getElementById('settingAccountPrivate').checked ? 1 : 0,
        allow_messages_from: document.getElementById('settingAllowMessages').value
    };

    try {
        const res = await API.put('/users/profile', payload);
        State.setCurrentUser(res.user);
        showToast('Privacy settings updated.', 'success');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Utility Helpers
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatTimeAgo(dateStr) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    const now = new Date();
    const seconds = Math.floor((now - date) / 1000);

    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days}d ago`;
    return date.toLocaleDateString();
}
