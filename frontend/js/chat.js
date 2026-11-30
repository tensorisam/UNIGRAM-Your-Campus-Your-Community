// UniGram Direct & Group Messaging Module

let currentActiveConversationId = null;
let currentActiveChatUserId = null;
let chatPollingTimer = null;
let selectedChatMedia = null;

async function loadConversationsList() {
    const list = document.getElementById('conversationsList');
    if (!list) return;

    try {
        const res = await API.get('/messages/conversations');
        State.conversations = res.conversations;

        // Update Nav Message Badge
        const totalUnread = State.conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
        const badge = document.getElementById('messagesBadge');
        const mobileDot = document.getElementById('mobileMsgDot');
        if (badge) {
            badge.textContent = totalUnread;
            badge.style.display = totalUnread > 0 ? 'inline-block' : 'none';
        }
        if (mobileDot) mobileDot.style.display = totalUnread > 0 ? 'block' : 'none';

        if (!State.conversations.length) {
            list.innerHTML = `
                <div class="text-center p-3 text-muted">
                    <p>No active conversations.</p>
                </div>
            `;
            return;
        }

        list.innerHTML = State.conversations.map(c => `
            <div class="conv-item ${c.id === currentActiveConversationId ? 'active' : ''} ${c.unread_count > 0 ? 'unread' : ''}" onclick="selectConversation(${c.id})">
                <div class="conv-avatar-wrap">
                    <img src="${c.display_avatar || '/uploads/avatars/default.png'}" alt="${c.display_name}">
                </div>
                <div class="conv-info">
                    <div class="conv-name-row">
                        <span class="conv-name">${c.display_name}</span>
                        <span class="conv-time">${c.last_message_time ? formatTimeAgo(c.last_message_time) : ''}</span>
                    </div>
                    <div class="conv-name-row">
                        <span class="conv-last-msg">${escapeHtml(c.last_message_content || 'Start a conversation')}</span>
                        ${c.unread_count > 0 ? `<span class="conv-badge">${c.unread_count}</span>` : ''}
                    </div>
                </div>
            </div>
        `).join('');

    } catch (err) {
        console.error('Error loading conversations:', err);
    }
}

async function selectConversation(convId) {
    currentActiveConversationId = convId;
    const conv = State.conversations.find(c => c.id === convId);

    document.getElementById('chatPlaceholder').style.display = 'none';
    const activeChat = document.getElementById('activeChatWrapper');
    activeChat.style.display = 'flex';

    if (conv) {
        document.getElementById('chatHeaderAvatar').src = conv.display_avatar || '/uploads/avatars/default.png';
        document.getElementById('chatHeaderTitle').textContent = conv.display_name;
        
        // Find other user id for report/block
        const otherMember = conv.members ? conv.members.find(m => m.id !== State.currentUser.id) : null;
        currentActiveChatUserId = otherMember ? otherMember.id : null;
    }

    // On mobile, switch views
    const sidebar = document.getElementById('messengerSidebar');
    if (window.innerWidth <= 768) {
        sidebar.classList.add('hidden');
    }

    await loadActiveChatMessages(convId);
    await loadConversationsList();

    // Start auto polling for new messages every 3.5s
    if (chatPollingTimer) clearInterval(chatPollingTimer);
    chatPollingTimer = setInterval(() => {
        if (currentActiveConversationId === convId) {
            loadActiveChatMessages(convId, true);
        }
    }, 3500);
}

function backToConversationsList() {
    const sidebar = document.getElementById('messengerSidebar');
    sidebar.classList.remove('hidden');
    document.getElementById('activeChatWrapper').style.display = 'none';
    document.getElementById('chatPlaceholder').style.display = 'flex';
    currentActiveConversationId = null;
    if (chatPollingTimer) clearInterval(chatPollingTimer);
}

async function loadActiveChatMessages(convId, isPolling = false) {
    const body = document.getElementById('chatMessagesBody');
    if (!body) return;

    try {
        const res = await API.get(`/messages/${convId}`);
        const messages = res.messages;

        const isAtBottom = body.scrollHeight - body.scrollTop <= body.clientHeight + 100;

        body.innerHTML = messages.map(m => {
            const isSent = (State.currentUser && State.currentUser.id === m.sender_id);
            return `
                <div class="message-bubble-row ${isSent ? 'sent' : 'received'}">
                    ${!isSent ? `<img src="${m.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">` : ''}
                    <div class="msg-bubble">
                        ${m.media_url ? `<img src="${m.media_url}" class="msg-media" onclick="window.open('${m.media_url}', '_blank')">` : ''}
                        ${m.content ? `<div>${escapeHtml(m.content)}</div>` : ''}
                        <span class="msg-time">${formatTimeAgo(m.created_at)}</span>
                    </div>
                </div>
            `;
        }).join('');

        if (!isPolling || isAtBottom) {
            body.scrollTop = body.scrollHeight;
        }
    } catch (err) {
        console.error('Error loading chat messages:', err);
    }
}

async function sendChatMessage() {
    const input = document.getElementById('chatMessageInput');
    const content = input.value.trim();
    if (!content && !selectedChatMedia) return;

    if (!currentActiveConversationId && !currentActiveChatUserId) {
        showToast('Please select a conversation first.', 'error');
        return;
    }

    try {
        let mediaUrl = '';
        let mediaType = '';
        if (selectedChatMedia) {
            const uploadRes = await API.uploadFile(selectedChatMedia, 'messages');
            mediaUrl = uploadRes.url;
            mediaType = uploadRes.media_type;
            selectedChatMedia = null;
        }

        const payload = {
            conversation_id: currentActiveConversationId,
            recipient_id: currentActiveChatUserId,
            content,
            media_url: mediaUrl,
            media_type: mediaType
        };

        input.value = '';
        const res = await API.post('/messages/send', payload);
        if (res.conversation_id && !currentActiveConversationId) {
            currentActiveConversationId = res.conversation_id;
        }
        await loadActiveChatMessages(currentActiveConversationId);
        await loadConversationsList();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function handleChatInputKeyDown(e) {
    if (e.key === 'Enter') {
        sendChatMessage();
    }
}

function triggerChatFileUpload() {
    document.getElementById('chatFileInput').click();
}

function handleChatFileUpload(e) {
    const file = e.target.files[0];
    if (!file) return;
    selectedChatMedia = file;
    showToast(`Attached ${file.name}. Type a message and press send!`, 'info');
}

// Start chat from profile or new chat dialog
async function startChatWithUser(userId, userName) {
    try {
        currentActiveChatUserId = userId;
        const res = await API.post('/messages/send', {
            recipient_id: userId
        });
        navigateTo('messages');
        await loadConversationsList();
        if (res.conversation_id) {
            await selectConversation(res.conversation_id);
        }
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function openNewChatModal() {
    document.getElementById('newChatUserSearch').value = '';
    searchUsersForChat();
    openModal('newChatModal');
}

async function searchUsersForChat(e) {
    const q = e ? e.target.value.trim() : '';
    const list = document.getElementById('newChatUserList');
    
    try {
        const res = await API.get(`/search?q=${encodeURIComponent(q)}&filter_type=users`);
        const users = res.users.filter(u => u.id !== State.currentUser.id);
        
        if (!users.length) {
            list.innerHTML = '<p class="text-muted p-3 text-center">No classmates found.</p>';
            return;
        }

        list.innerHTML = users.map(u => `
            <div class="suggested-user-item p-2" onclick="closeModal('newChatModal'); startChatWithUser(${u.id}, '${u.full_name}')" style="cursor:pointer;">
                <div class="suggested-user-info">
                    <img src="${u.avatar || '/uploads/avatars/default.png'}" class="avatar-sm">
                    <div class="suggested-user-meta">
                        <span class="suggested-name">${u.full_name}</span>
                        <span class="suggested-dept">${u.department} • @${u.username}</span>
                    </div>
                </div>
                <button class="btn btn-primary btn-sm"><i class="fa-solid fa-paper-plane"></i></button>
            </div>
        `).join('');
    } catch (err) {
        list.innerHTML = '<p class="text-danger p-2">Failed to search students.</p>';
    }
}
