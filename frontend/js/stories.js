// UniGram Campus Stories Module

let activeStoryGroup = null;
let currentStorySlideIndex = 0;
let storyTimer = null;
let selectedStoryFile = null;

async function loadStories() {
    const container = document.getElementById('storiesContainer');
    if (!container) return;

    try {
        const res = await API.get('/stories');
        State.stories = res.grouped_stories || [];

        // Retain Create Story item
        const createItem = container.querySelector('.create-story');
        container.innerHTML = '';
        if (createItem) container.appendChild(createItem);

        State.stories.forEach(group => {
            const el = document.createElement('div');
            el.className = 'story-item';
            el.onclick = () => openStoryViewer(group);
            el.innerHTML = `
                <div class="story-avatar-wrap ${group.all_viewed ? 'viewed' : ''}">
                    <img src="${group.avatar || '/uploads/avatars/default.png'}" alt="${group.full_name}">
                </div>
                <span class="story-username">${group.username}</span>
            `;
            container.appendChild(el);
        });
    } catch (err) {
        console.error('Error loading stories:', err);
    }
}

function openStoryViewer(group) {
    activeStoryGroup = group;
    currentStorySlideIndex = 0;
    
    const modal = document.getElementById('storyViewerModal');
    modal.style.display = 'flex';
    
    renderStorySlide();
}

function renderStorySlide() {
    if (!activeStoryGroup || !activeStoryGroup.stories.length) {
        closeStoryViewer();
        return;
    }

    const story = activeStoryGroup.stories[currentStorySlideIndex];
    const isOwner = State.currentUser && State.currentUser.id === activeStoryGroup.user_id;

    // Header Info
    document.getElementById('storyViewerAvatar').src = activeStoryGroup.avatar || '/uploads/avatars/default.png';
    document.getElementById('storyViewerUsername').textContent = `${activeStoryGroup.full_name} (${story.department_tag || activeStoryGroup.department})`;
    document.getElementById('storyViewerTime').textContent = formatTimeAgo(story.created_at);

    // Delete Button for owner/staff
    const delBtn = document.getElementById('storyViewerDeleteBtn');
    delBtn.style.display = isOwner ? 'block' : 'none';

    // Media & Overlays
    const imgEl = document.getElementById('storyViewerMediaImg');
    imgEl.src = story.media_url;

    const overlayText = document.getElementById('storyViewerOverlayText');
    overlayText.textContent = story.text_overlay || '';
    overlayText.style.display = story.text_overlay ? 'block' : 'none';

    const overlayEmoji = document.getElementById('storyViewerOverlayEmoji');
    overlayEmoji.textContent = story.emoji || '';
    overlayEmoji.style.display = story.emoji ? 'block' : 'none';

    // Footer (Viewer Count)
    const footer = document.getElementById('storyViewerFooter');
    const viewersText = document.getElementById('storyViewersCountText');
    if (isOwner) {
        footer.style.display = 'flex';
        viewersText.textContent = `${story.viewers_count} campus viewers`;
    } else {
        footer.style.display = 'none';
    }

    // Mark as viewed in backend
    API.post(`/stories/${story.id}/view`, {}).catch(() => {});

    // Render Progress Bars
    const barsWrap = document.getElementById('storyProgressBars');
    barsWrap.innerHTML = activeStoryGroup.stories.map((_, idx) => `
        <div class="story-progress-seg">
            <div class="story-progress-fill" id="story_fill_${idx}" style="width: ${idx < currentStorySlideIndex ? '100%' : '0%'}"></div>
        </div>
    `).join('');

    // Start 5-second slide timer
    if (storyTimer) clearInterval(storyTimer);
    let progress = 0;
    const currentFill = document.getElementById(`story_fill_${currentStorySlideIndex}`);
    
    storyTimer = setInterval(() => {
        progress += 2;
        if (currentFill) currentFill.style.width = `${progress}%`;
        if (progress >= 100) {
            clearInterval(storyTimer);
            nextStorySlide();
        }
    }, 100);
}

function nextStorySlide() {
    if (!activeStoryGroup) return;
    if (currentStorySlideIndex < activeStoryGroup.stories.length - 1) {
        currentStorySlideIndex++;
        renderStorySlide();
    } else {
        closeStoryViewer();
    }
}

function prevStorySlide() {
    if (!activeStoryGroup) return;
    if (currentStorySlideIndex > 0) {
        currentStorySlideIndex--;
        renderStorySlide();
    }
}

function closeStoryViewer() {
    if (storyTimer) clearInterval(storyTimer);
    document.getElementById('storyViewerModal').style.display = 'none';
    activeStoryGroup = null;
    loadStories();
}

async function deleteCurrentActiveStory() {
    if (!activeStoryGroup) return;
    const story = activeStoryGroup.stories[currentStorySlideIndex];
    if (!confirm('Delete this story?')) return;

    try {
        await API.delete(`/stories/${story.id}`);
        showToast('Story removed.', 'info');
        closeStoryViewer();
        loadStories();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

async function openStoryViewersListModal() {
    if (!activeStoryGroup) return;
    const story = activeStoryGroup.stories[currentStorySlideIndex];
    
    try {
        const res = await API.get(`/stories/${story.id}/viewers`);
        const list = document.getElementById('storyViewersList');
        if (!res.viewers.length) {
            list.innerHTML = '<p class="text-muted p-3 text-center">No views recorded yet.</p>';
        } else {
            list.innerHTML = res.viewers.map(v => `
                <div class="suggested-user-item p-2">
                    <div class="suggested-user-info" onclick="navigateToProfileByUsername('${v.username}')">
                        <img src="${v.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">
                        <div class="suggested-user-meta">
                            <span class="suggested-name">${v.full_name}</span>
                            <span class="suggested-dept">${v.department}</span>
                        </div>
                    </div>
                </div>
            `).join('');
        }
        openModal('storyViewersModal');
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Story Creation Modal
function openCreateStoryModal() {
    selectedStoryFile = null;
    document.getElementById('storyTextInput').value = '';
    document.getElementById('storyMediaPreviewImg').style.display = 'none';
    document.getElementById('storyTextOverlayPreview').textContent = '';
    document.getElementById('storyPreviewBox').querySelector('.story-placeholder-inner').style.display = 'flex';
    openModal('createStoryModal');
}

function triggerStoryMediaSelect() {
    document.getElementById('storyFileInput').click();
}

function handleStoryMediaSelect(e) {
    const file = e.target.files[0];
    if (!file) return;

    selectedStoryFile = file;
    const url = URL.createObjectURL(file);
    
    const imgEl = document.getElementById('storyMediaPreviewImg');
    imgEl.src = url;
    imgEl.style.display = 'block';
    document.getElementById('storyPreviewBox').querySelector('.story-placeholder-inner').style.display = 'none';
}

function updateStoryPreviewText(e) {
    document.getElementById('storyTextOverlayPreview').textContent = e.target.value;
}

function updateStoryPreviewEmoji(e) {
    document.getElementById('storyEmojiPreview').textContent = e.target.value;
}

async function handleCreateStorySubmit(e) {
    e.preventDefault();
    if (!selectedStoryFile) {
        showToast('Please select a photo or video for your story.', 'error');
        return;
    }

    const btn = document.getElementById('btnPublishStory');
    btn.disabled = true;
    btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Uploading...';

    try {
        const uploadRes = await API.uploadFile(selectedStoryFile, 'stories');
        
        const payload = {
            media_url: uploadRes.url,
            media_type: uploadRes.media_type,
            text_overlay: document.getElementById('storyTextInput').value.trim(),
            emoji: document.getElementById('storyEmojiSelect').value,
            department_tag: document.getElementById('storyDeptTag').value.trim()
        };

        const res = await API.post('/stories', payload);
        showToast(res.message, 'success');
        closeModal('createStoryModal');
        await loadStories();
    } catch (err) {
        showToast(err.message, 'error');
    } finally {
        btn.disabled = false;
        btn.innerHTML = 'Publish Story (24h)';
    }
}
