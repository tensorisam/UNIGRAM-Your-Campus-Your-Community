// UniGram Campus Feed & Post Creation Module

let currentPostFiles = [];

async function loadFeedPosts(tab = 'all', append = false) {
    const container = document.getElementById('postsContainer');
    const loader = document.getElementById('feedLoader');
    if (!container) return;

    if (!append) {
        container.innerHTML = `
            <div class="skeleton-post card">
                <div class="skeleton-header"></div>
                <div class="skeleton-image"></div>
                <div class="skeleton-text"></div>
            </div>
        `;
    }

    try {
        const res = await API.get(`/posts?tab=${tab}`);
        State.posts = res.posts;

        if (State.posts.length === 0) {
            container.innerHTML = `
                <div class="card p-4 text-center" style="padding: 40px 20px;">
                    <i class="fa-solid fa-graduation-cap text-primary" style="font-size: 3rem; margin-bottom: 12px;"></i>
                    <h3>No Campus Posts Found</h3>
                    <p class="text-muted" style="margin-top: 6px;">Be the first student or club to share something exciting with your campus!</p>
                    <button class="btn btn-primary btn-sm" style="margin-top: 14px;" onclick="openCreatePostModal()">
                        <i class="fa-solid fa-plus"></i> Create Post
                    </button>
                </div>
            `;
            return;
        }

        container.innerHTML = State.posts.map(post => renderPostCardHtml(post)).join('');
    } catch (err) {
        container.innerHTML = `
            <div class="card p-4 text-center text-danger" style="padding: 30px;">
                <p>Failed to load campus feed. Please check connection.</p>
            </div>
        `;
    }
}

function renderPostCardHtml(post) {
    const isOwner = State.currentUser && State.currentUser.id === post.user_id;
    const isMod = State.currentUser && ['moderator', 'admin', 'super_admin'].includes(State.currentUser.role);
    
    // Format hashtags and mentions
    let formattedCaption = escapeHtml(post.caption || '');
    formattedCaption = formattedCaption.replace(/#([a-zA-Z0-9_]+)/g, '<span class="hashtag" onclick="searchHashtag(\'$1\')">#$1</span>');
    formattedCaption = formattedCaption.replace(/@([a-zA-Z0-9_]+)/g, '<span class="mention" onclick="navigateToProfileByUsername(\'$1\')">@$1</span>');

    // Media Carousel
    let mediaHtml = '';
    if (post.media && post.media.length > 0) {
        if (post.media.length === 1) {
            const m = post.media[0];
            if (m.media_type === 'video') {
                mediaHtml = `
                    <div class="post-media-container">
                        <video src="${m.media_url}" controls class="post-media-video"></video>
                    </div>
                `;
            } else {
                mediaHtml = `
                    <div class="post-media-container">
                        <img src="${m.media_url}" alt="Campus Media" class="post-media-img" loading="lazy" ondblclick="handlePostDoubleClickLike(${post.id})">
                    </div>
                `;
            }
        } else {
            // Multi-image Carousel
            mediaHtml = `
                <div class="post-media-container carousel-wrap" id="carousel_${post.id}">
                    <img src="${post.media[0].media_url}" id="carousel_img_${post.id}" alt="Post Media" class="post-media-img" ondblclick="handlePostDoubleClickLike(${post.id})">
                    <button class="carousel-arrow prev" onclick="navigateCarousel(${post.id}, -1)"><i class="fa-solid fa-chevron-left"></i></button>
                    <button class="carousel-arrow next" onclick="navigateCarousel(${post.id}, 1)"><i class="fa-solid fa-chevron-right"></i></button>
                    <div class="carousel-indicators" id="carousel_ind_${post.id}">
                        ${post.media.map((_, i) => `<span class="carousel-dot ${i === 0 ? 'active' : ''}"></span>`).join('')}
                    </div>
                </div>
            `;
        }
    }

    return `
        <article class="card post-card" id="post_card_${post.id}">
            <div class="post-header">
                <div class="post-author" onclick="navigateToProfileByUsername('${post.username}')">
                    <img src="${post.avatar || '/uploads/avatars/default.png'}" alt="${post.full_name}" class="avatar-sm">
                    <div class="author-meta">
                        <div class="author-name-row">
                            <span class="author-name">${post.full_name}</span>
                            ${post.is_announcement ? '<span class="badge badge-verified"><i class="fa-solid fa-bullhorn"></i> Official</span>' : ''}
                            ${post.is_verified ? '<span class="author-badge" title="Verified Campus Member"><i class="fa-solid fa-circle-check"></i></span>' : ''}
                        </div>
                        <div class="post-subinfo">
                            <span class="post-dept">${post.user_department || 'University'}</span>
                            <span>•</span>
                            <span class="post-timestamp">${formatTimeAgo(post.created_at)}</span>
                        </div>
                    </div>
                </div>

                <div class="post-header-options">
                    <button class="post-options-btn" onclick="openPostOptionsMenu(${post.id}, ${isOwner || isMod})">
                        <i class="fa-solid fa-ellipsis"></i>
                    </button>
                </div>
            </div>

            ${mediaHtml}

            <div class="post-body">
                <div class="post-actions-row">
                    <div class="action-group-left">
                        <button class="post-act-btn ${post.is_liked ? 'liked' : ''}" id="like_btn_${post.id}" onclick="togglePostLike(${post.id})">
                            <i class="fa-${post.is_liked ? 'solid' : 'regular'} fa-heart"></i>
                            <span class="act-count" id="like_count_${post.id}">${post.likes_count}</span>
                        </button>
                        <button class="post-act-btn" onclick="openCommentsModal(${post.id})">
                            <i class="fa-regular fa-comment"></i>
                            <span class="act-count">${post.comments_count}</span>
                        </button>
                        <button class="post-act-btn" onclick="sharePostLink(${post.id})" title="Share Post Link">
                            <i class="fa-regular fa-paper-plane"></i>
                        </button>
                    </div>
                    <button class="post-act-btn ${post.is_saved ? 'saved' : ''}" id="save_btn_${post.id}" onclick="togglePostSave(${post.id})" title="Save to Bookmarks">
                        <i class="fa-${post.is_saved ? 'solid' : 'regular'} fa-bookmark"></i>
                    </button>
                </div>

                ${post.location ? `<div class="post-location-tag"><i class="fa-solid fa-location-dot"></i> ${escapeHtml(post.location)}</div>` : ''}

                <div class="post-caption">
                    <strong onclick="navigateToProfileByUsername('${post.username}')" style="cursor:pointer;">${post.username}</strong> ${formattedCaption}
                </div>

                ${post.comments_count > 0 ? `
                    <div class="post-comments-preview">
                        <a href="javascript:void(0)" class="view-comments-btn" onclick="openCommentsModal(${post.id})">
                            View all ${post.comments_count} comments
                        </a>
                    </div>
                ` : ''}

                <div class="comment-input-row">
                    <input type="text" placeholder="Add a comment for ${post.full_name}..." id="inline_comment_${post.id}" onkeydown="handleInlineCommentKeyDown(event, ${post.id})">
                    <button class="btn btn-secondary btn-sm" onclick="submitInlineComment(${post.id})">Post</button>
                </div>
            </div>
        </article>
    `;
}

// Change Feed Tab
function changeFeedTab(tab) {
    State.activeFeedTab = tab;
    document.querySelectorAll('.feed-tab').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-tab') === tab);
    });
    loadFeedPosts(tab);
}

// Like / Save Actions
async function togglePostLike(postId) {
    try {
        const res = await API.post(`/posts/${postId}/like`, {});
        const btn = document.getElementById(`like_btn_${postId}`);
        const count = document.getElementById(`like_count_${postId}`);
        if (btn && count) {
            btn.classList.toggle('liked', res.liked);
            btn.querySelector('i').className = `fa-${res.liked ? 'solid' : 'regular'} fa-heart`;
            count.textContent = res.likes_count;
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function handlePostDoubleClickLike(postId) {
    const btn = document.getElementById(`like_btn_${postId}`);
    if (btn && !btn.classList.contains('liked')) {
        await togglePostLike(postId);
    }
}

async function togglePostSave(postId) {
    try {
        const res = await API.post(`/posts/${postId}/save`, {});
        const btn = document.getElementById(`save_btn_${postId}`);
        if (btn) {
            btn.classList.toggle('saved', res.saved);
            btn.querySelector('i').className = `fa-${res.saved ? 'solid' : 'regular'} fa-bookmark`;
        }
        showToast(res.message, 'info');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Post Creation
function openCreatePostModal() {
    currentPostFiles = [];
    document.getElementById('postCaption').value = '';
    document.getElementById('postLocation').value = '';
    document.getElementById('postMediaPreviewStrip').innerHTML = '';
    openModal('createPostModal');
}

function triggerPostMediaSelect() {
    document.getElementById('postFileInput').click();
}

function handlePostMediaSelect(e) {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    
    currentPostFiles.push(...files);
    renderPostMediaPreviews();
}

function renderPostMediaPreviews() {
    const strip = document.getElementById('postMediaPreviewStrip');
    strip.innerHTML = currentPostFiles.map((f, idx) => {
        const url = URL.createObjectURL(f);
        return `
            <div class="preview-thumb">
                <img src="${url}" alt="Preview">
                <button type="button" class="remove-thumb-btn" onclick="removePostMediaFile(${idx})">
                    <i class="fa-solid fa-xmark"></i>
                </button>
            </div>
        `;
    }).join('');
}

function removePostMediaFile(index) {
    currentPostFiles.splice(index, 1);
    renderPostMediaPreviews();
}

async function handleCreatePostSubmit(e) {
    e.preventDefault();
    const caption = document.getElementById('postCaption').value.trim();
    const location = document.getElementById('postLocation').value.trim();
    const visibility = document.getElementById('postVisibility').value;
    const isAnnCheckbox = document.getElementById('postIsAnnouncement');
    const isAnnouncement = isAnnCheckbox && isAnnCheckbox.checked ? 1 : 0;

    const btn = document.getElementById('btnPublishPost');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading & Publishing...';

    try {
        // Upload media files
        const mediaUrls = [];
        for (const file of currentPostFiles) {
            const uploadRes = await API.uploadFile(file, 'posts');
            mediaUrls.push({
                url: uploadRes.url,
                type: uploadRes.media_type
            });
        }

        const payload = {
            caption,
            location,
            visibility,
            is_announcement: isAnnouncement,
            media_urls: mediaUrls
        };

        const res = await API.post('/posts', payload);
        showToast(res.message, 'success');
        closeModal('createPostModal');
        await loadFeedPosts(State.activeFeedTab);
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Publish Post';
    }
}

// Inline Comment Submission
async function submitInlineComment(postId) {
    const input = document.getElementById(`inline_comment_${postId}`);
    const content = input.value.trim();
    if (!content) return;

    try {
        await API.post(`/posts/${postId}/comments`, { content });
        input.value = '';
        showToast('Comment posted.', 'success');
        await loadFeedPosts(State.activeFeedTab);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function handleInlineCommentKeyDown(e, postId) {
    if (e.key === 'Enter') {
        submitInlineComment(postId);
    }
}

// Post Options Menu
function openPostOptionsMenu(postId, canDelete) {
    if (canDelete) {
        if (confirm('Delete this post from campus feed?')) {
            deletePost(postId);
        }
    } else {
        openReportModal('post', postId);
    }
}

async function deletePost(postId) {
    try {
        const res = await API.delete(`/posts/${postId}`);
        showToast(res.message, 'info');
        const card = document.getElementById(`post_card_${postId}`);
        if (card) card.remove();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function sharePostLink(postId) {
    const url = `${window.location.origin}/#post_${postId}`;
    navigator.clipboard.writeText(url).then(() => {
        showToast('Post link copied to clipboard!', 'success');
    }).catch(() => {
        showToast(`Post URL: ${url}`, 'info');
    });
}

// Carousel Navigation
const carouselStates = {};
function navigateCarousel(postId, dir) {
    const post = State.posts.find(p => p.id === postId);
    if (!post || !post.media || post.media.length <= 1) return;

    if (carouselStates[postId] === undefined) carouselStates[postId] = 0;
    carouselStates[postId] = (carouselStates[postId] + dir + post.media.length) % post.media.length;

    const currentIdx = carouselStates[postId];
    const img = document.getElementById(`carousel_img_${postId}`);
    if (img) img.src = post.media[currentIdx].media_url;

    const ind = document.getElementById(`carousel_ind_${postId}`);
    if (ind) {
        ind.querySelectorAll('.carousel-dot').forEach((d, i) => {
            d.classList.toggle('active', i === currentIdx);
        });
    }
}
