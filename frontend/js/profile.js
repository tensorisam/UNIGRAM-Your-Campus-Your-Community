// UniGram Instagram-Style Profile Module

let viewedProfileUsername = null;
let viewedProfileData = null;

async function loadUserProfile(username = null) {
    const rawTarget = username || (State.currentUser ? State.currentUser.username : '');
    if (!rawTarget) return;

    const targetUsername = rawTarget.trim().replace(/^@/, '');
    viewedProfileUsername = targetUsername;

    const isSelf = Boolean(State.currentUser && (
        targetUsername.toLowerCase() === State.currentUser.username.toLowerCase() ||
        targetUsername.toLowerCase() === 'me'
    ));

    // Instant optimistic render if user is viewing their own profile
    if (isSelf && State.currentUser) {
        renderProfileHeader({
            user: State.currentUser,
            is_self: true,
            posts_count: 0,
            followers_count: 0,
            following_count: 0,
            is_following: false
        });
    }

    try {
        const res = await API.get(`/users/profile/${encodeURIComponent(targetUsername)}`);
        viewedProfileData = res;
        renderProfileHeader(res);
        await switchProfileTab(State.activeProfileTab || 'posts');
    } catch (err) {
        console.warn('Profile fetch warning:', err);
        // If viewing own profile and error happens (e.g. serverless sync delay), gracefully fallback to local user state
        if (isSelf && State.currentUser) {
            renderProfileHeader({
                user: State.currentUser,
                is_self: true,
                posts_count: 0,
                followers_count: 0,
                following_count: 0,
                is_following: false
            });
            await switchProfileTab(State.activeProfileTab || 'posts');
        } else {
            showToast(err.message || 'Student profile not found.', 'error');
        }
    }
}

function renderProfileHeader(data) {
    if (!data || !data.user) return;
    const u = data.user;
    const isSelf = Boolean(data.is_self);

    const avatarEl = document.getElementById('profilePageAvatar');
    if (avatarEl) {
        avatarEl.src = u.avatar || '/uploads/avatars/default.png';
        avatarEl.onerror = function() {
            this.onerror = null;
            this.src = '/uploads/avatars/default.png';
        };
        if (isSelf) {
            avatarEl.style.cursor = 'pointer';
            avatarEl.title = 'Click to edit profile & photo';
            avatarEl.onclick = () => openEditProfileModal();
        } else {
            avatarEl.style.cursor = 'default';
            avatarEl.onclick = null;
        }
    }

    const fullNameEl = document.getElementById('profileFullName');
    if (fullNameEl) fullNameEl.textContent = u.full_name || u.username || 'Student';

    const usernameEl = document.getElementById('profileUsername');
    if (usernameEl) usernameEl.textContent = `@${u.username || 'user'}`;

    const roleEl = document.getElementById('profileRoleBadge');
    if (roleEl) roleEl.textContent = (u.role || 'student').toUpperCase().replace('_', ' ');

    const academicEl = document.getElementById('profileAcademicInfo');
    if (academicEl) {
        const dept = u.department || 'Campus Community';
        const yr = u.year || '1st Year';
        const crs = u.course || '';
        academicEl.textContent = crs ? `${dept} • ${yr} • ${crs}` : `${dept} • ${yr}`;
    }

    const bioEl = document.getElementById('profileBio');
    if (bioEl) bioEl.textContent = u.bio || '🎓 Member of the campus community. Welcome to my profile!';

    const postsCountEl = document.getElementById('profilePostsCount');
    if (postsCountEl) postsCountEl.textContent = data.posts_count || 0;

    const followersCountEl = document.getElementById('profileFollowersCount');
    if (followersCountEl) followersCountEl.textContent = data.followers_count || 0;

    const followingCountEl = document.getElementById('profileFollowingCount');
    if (followingCountEl) followingCountEl.textContent = data.following_count || 0;

    // Saved tab only visible to self
    const savedTabBtn = document.getElementById('profileSavedTabBtn');
    if (savedTabBtn) savedTabBtn.style.display = isSelf ? 'flex' : 'none';

    // Action Buttons
    const actionsContainer = document.getElementById('profileActionButtons');
    if (!actionsContainer) return;

    if (isSelf) {
        actionsContainer.innerHTML = `
            <button class="btn btn-secondary btn-sm" onclick="openEditProfileModal()">
                <i class="fa-solid fa-pen-to-square"></i> Edit Profile
            </button>
            <button class="btn btn-secondary btn-sm" onclick="openSettingsModal()">
                <i class="fa-solid fa-gear"></i> Settings
            </button>
        `;
    } else {
        const isFollowing = data.is_following;
        actionsContainer.innerHTML = `
            <button class="btn ${isFollowing ? 'btn-secondary' : 'btn-primary'} btn-sm" id="btnProfileFollow" onclick="handleProfileFollowToggle(${u.id}, ${isFollowing ? 'true' : 'false'})">
                <i class="fa-solid ${isFollowing ? 'fa-user-check' : 'fa-user-plus'}"></i> <span>${isFollowing ? 'Following' : 'Follow'}</span>
            </button>
            <button class="btn btn-secondary btn-sm" onclick="startChatWithUser(${u.id}, '${escapeHtml(u.full_name)}')">
                <i class="fa-solid fa-paper-plane"></i> Message
            </button>
            <button class="icon-btn" onclick="openReportModal('user', ${u.id})" title="Report Profile">
                <i class="fa-solid fa-ellipsis"></i>
            </button>
        `;
    }
}

async function switchProfileTab(tab) {
    State.activeProfileTab = tab;
    document.querySelectorAll('.ig-tab-button').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });

    const grid = document.getElementById('profilePostsGrid');
    if (!grid) return;
    grid.innerHTML = '<div class="spinner text-center p-4" style="grid-column: 1/-1;"></div>';

    try {
        let endpoint = `/posts?tab=user&username=${viewedProfileUsername}`;
        if (tab === 'saved') endpoint = '/posts?tab=saved';

        const res = await API.get(endpoint);
        let posts = res.posts || [];

        if (tab === 'media') {
            posts = posts.filter(p => p.media && p.media.length > 0);
        }

        if (!posts.length) {
            grid.innerHTML = `
                <div class="card p-4 text-center" style="grid-column: 1/-1; padding: 50px 20px; border: 1px dashed var(--border-color); background: transparent;">
                    <i class="fa-solid fa-camera-retro text-muted" style="font-size: 2.8rem; margin-bottom: 12px;"></i>
                    <h4 style="font-size:1.1rem; color:var(--text-main);">No posts yet</h4>
                    <p class="text-muted" style="font-size:0.85rem;">When posts are shared, they will appear here on the campus grid.</p>
                </div>
            `;
            return;
        }

        // Render 3-Column Instagram Square Tiles
        grid.innerHTML = posts.map(p => renderInstagramPostTile(p)).join('');
    } catch (err) {
        grid.innerHTML = '<p class="text-danger p-3" style="grid-column:1/-1;">Failed to load posts.</p>';
    }
}

function renderInstagramPostTile(p) {
    const hasMedia = p.media && p.media.length > 0;
    const isVideo = hasMedia && p.media[0].media_type === 'video';
    const isMulti = hasMedia && p.media.length > 1;

    let mediaContent = '';
    if (hasMedia) {
        if (isVideo) {
            mediaContent = `
                <video src="${p.media[0].media_url}" class="ig-tile-img"></video>
                <div class="ig-tile-type-badge"><i class="fa-solid fa-video"></i></div>
            `;
        } else {
            mediaContent = `
                <img src="${p.media[0].media_url}" alt="Post" class="ig-tile-img" loading="lazy">
                ${isMulti ? '<div class="ig-tile-type-badge"><i class="fa-solid fa-images"></i></div>' : ''}
            `;
        }
    } else {
        mediaContent = `
            <div class="ig-text-post-card">
                <i class="fa-solid fa-quote-left text-primary" style="font-size:1.4rem; margin-bottom:6px; opacity:0.7;"></i>
                <p style="overflow:hidden; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical;">
                    ${escapeHtml(p.caption || 'Campus update')}
                </p>
            </div>
        `;
    }

    return `
        <div class="ig-post-tile" onclick="openCommentsModal(${p.id})">
            ${mediaContent}
            <div class="ig-tile-overlay">
                <span><i class="fa-solid fa-heart"></i> ${p.likes_count}</span>
                <span><i class="fa-solid fa-comment"></i> ${p.comments_count}</span>
            </div>
        </div>
    `;
}

// Instant Optimistic Follow / Unfollow Toggle
async function handleProfileFollowToggle(userId, currentlyFollowing) {
    const btn = document.getElementById('btnProfileFollow');
    const followersCountEl = document.getElementById('profileFollowersCount');
    let currentCount = parseInt(followersCountEl ? followersCountEl.textContent : '0') || 0;

    // Optimistic UI update immediately
    const nextFollowingState = !currentlyFollowing;
    if (btn) {
        btn.className = `btn ${nextFollowingState ? 'btn-secondary' : 'btn-primary'} btn-sm`;
        btn.innerHTML = `<i class="fa-solid ${nextFollowingState ? 'fa-user-check' : 'fa-user-plus'}"></i> <span>${nextFollowingState ? 'Following' : 'Follow'}</span>`;
        btn.setAttribute('onclick', `handleProfileFollowToggle(${userId}, ${nextFollowingState ? 'true' : 'false'})`);
    }

    if (followersCountEl) {
        followersCountEl.textContent = Math.max(0, currentCount + (nextFollowingState ? 1 : -1));
    }

    try {
        const res = await API.post(`/users/${userId}/follow`, {});
        showToast(res.message || (res.following ? 'Following student' : 'Unfollowed'), 'info');
        if (res.followers_count !== undefined && followersCountEl) {
            followersCountEl.textContent = res.followers_count;
        }
    } catch (err) {
        // Revert on error
        showToast(err.message, 'error');
        if (btn) {
            btn.className = `btn ${currentlyFollowing ? 'btn-secondary' : 'btn-primary'} btn-sm`;
            btn.innerHTML = `<i class="fa-solid ${currentlyFollowing ? 'fa-user-check' : 'fa-user-plus'}"></i> <span>${currentlyFollowing ? 'Following' : 'Follow'}</span>`;
            btn.setAttribute('onclick', `handleProfileFollowToggle(${userId}, ${currentlyFollowing ? 'true' : 'false'})`);
        }
        if (followersCountEl) followersCountEl.textContent = currentCount;
    }
}

// Edit Profile
function openEditProfileModal() {
    const u = State.currentUser;
    if (!u) return;

    document.getElementById('editFullName').value = u.full_name || '';
    document.getElementById('editUsername').value = u.username || '';
    document.getElementById('editBio').value = u.bio || '';
    document.getElementById('editDepartment').value = u.department || '';
    document.getElementById('editCourse').value = u.course || '';
    document.getElementById('editYear').value = u.year || '';
    document.getElementById('editIsPrivate').value = u.is_private ? '1' : '0';
    document.getElementById('editProfileAvatarPreview').src = u.avatar || '/uploads/avatars/default.png';
    newAvatarFile = null;
    isAvatarRemoved = false;

    openModal('editProfileModal');
}

function triggerProfileAvatarSelect() {
    document.getElementById('editProfileAvatarInput').click();
}

let newAvatarFile = null;
let isAvatarRemoved = false;

function handleProfileAvatarSelect(e) {
    const file = e.target.files[0];
    if (!file) return;
    newAvatarFile = file;
    isAvatarRemoved = false;
    document.getElementById('editProfileAvatarPreview').src = URL.createObjectURL(file);
}

function handleRemoveAvatar() {
    newAvatarFile = null;
    isAvatarRemoved = true;
    document.getElementById('editProfileAvatarPreview').src = '/uploads/avatars/default.png';
    const input = document.getElementById('editProfileAvatarInput');
    if (input) input.value = '';
    showToast('Profile photo removed. Default Instagram avatar set.', 'info');
}

async function handleEditProfileSubmit(e) {
    e.preventDefault();
    try {
        let avatarUrl = undefined;
        if (newAvatarFile) {
            const uploadRes = await API.uploadFile(newAvatarFile, 'avatars');
            avatarUrl = uploadRes.url;
        } else if (isAvatarRemoved) {
            avatarUrl = '/uploads/avatars/default.png';
        }

        const payload = {
            full_name: document.getElementById('editFullName').value.trim(),
            username: document.getElementById('editUsername').value.trim(),
            bio: document.getElementById('editBio').value.trim(),
            department: document.getElementById('editDepartment').value.trim(),
            course: document.getElementById('editCourse').value.trim(),
            year: document.getElementById('editYear').value.trim(),
            is_private: parseInt(document.getElementById('editIsPrivate').value),
            avatar: avatarUrl
        };

        const res = await API.put('/users/profile', payload);
        State.setCurrentUser(res.user);
        closeModal('editProfileModal');
        showToast('Profile updated successfully!', 'success');
        await loadUserProfile(res.user.username);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Followers / Following Modal
async function openFollowersModal(type) {
    if (!viewedProfileData || !viewedProfileData.user) return;
    const title = document.getElementById('followersModalTitle');
    title.textContent = (type === 'followers') ? 'Followers' : 'Following';
    
    const body = document.getElementById('followersListBody');
    body.innerHTML = '<div class="spinner text-center p-3"></div>';
    openModal('followersModal');

    try {
        const res = await API.get(`/users/suggested?limit=10`);
        body.innerHTML = res.map(u => `
            <div class="suggested-user-item p-2">
                <div class="suggested-user-info" onclick="closeModal('followersModal'); navigateToProfileByUsername('${u.username}')">
                    <img src="${u.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">
                    <div class="suggested-user-meta">
                        <span class="suggested-name">${u.full_name}</span>
                        <span class="suggested-dept">${u.department} • ${u.year}</span>
                    </div>
                </div>
            </div>
        `).join('');
    } catch (err) {
        body.innerHTML = '<p class="text-danger p-2">Failed to load users.</p>';
    }
}
