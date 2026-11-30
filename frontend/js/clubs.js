// UniGram Clubs & Societies Module

async function loadClubs() {
    const grid = document.getElementById('clubsGridContainer');
    if (!grid) return;

    grid.innerHTML = '<div class="spinner text-center p-4" style="grid-column: 1/-1;"></div>';

    try {
        const res = await API.get('/clubs');
        State.clubs = (res && Array.isArray(res.clubs)) ? res.clubs : [];

        if (!State.clubs.length) {
            grid.innerHTML = `
                <div class="card p-4 text-center" style="grid-column: 1/-1; padding: 40px 20px;">
                    <i class="fa-solid fa-people-group text-muted" style="font-size: 3rem; margin-bottom: 12px;"></i>
                    <h3>No Campus Clubs Registered</h3>
                    <p class="text-muted">Start a student organization, sports club, or coding society today!</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = State.clubs.map(c => `
            <div class="card club-card-full" style="border-radius: var(--radius-lg); overflow: hidden; display: flex; flex-direction: column;">
                <div style="height: 120px; position: relative; background: #111;">
                    <img src="${c.banner_url || 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=800'}" alt="${c.name}" style="width: 100%; height: 100%; object-fit: cover;">
                </div>
                <div style="padding: 20px; padding-top: 0; position: relative; flex: 1; display: flex; flex-direction: column;">
                    <div style="display: flex; align-items: flex-end; justify-content: space-between; margin-top: -30px; margin-bottom: 12px;">
                        <img src="${c.logo_url || 'https://images.unsplash.com/photo-1485827404703-89b55fcc595e?w=200'}" alt="${c.name}" style="width: 60px; height: 60px; border-radius: var(--radius-md); border: 3px solid var(--bg-card); object-fit: cover; background: #fff;">
                        <button class="btn ${c.is_member ? 'btn-secondary' : 'btn-primary'} btn-sm" onclick="toggleClubMembership(${c.id})">
                            <i class="fa-solid ${c.is_member ? 'fa-check' : 'fa-plus'}"></i>
                            ${c.is_member ? 'Joined' : 'Join Society'}
                        </button>
                    </div>

                    <h3 style="font-size: 1.15rem;">${escapeHtml(c.name)}</h3>
                    <span style="font-size: 0.78rem; font-weight: 700; color: var(--primary); margin: 2px 0 8px 0;">${c.category}</span>
                    <p style="font-size: 0.88rem; color: var(--text-muted); line-height: 1.5; margin-bottom: 14px; flex: 1;">
                        ${escapeHtml(c.description)}
                    </p>

                    <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid var(--border-color); padding-top: 12px; margin-top: auto; font-size: 0.82rem; color: var(--text-muted);">
                        <span><i class="fa-solid fa-users text-primary"></i> ${c.members_count} Student Members</span>
                        ${c.leader_name ? `<span>Lead: ${c.leader_name}</span>` : ''}
                    </div>
                </div>
            </div>
        `).join('');

    } catch (err) {
        console.error('Error loading clubs:', err);
    }
}

async function toggleClubMembership(clubId) {
    try {
        const res = await API.post(`/clubs/${clubId}/join`, {});
        showToast(res.joined ? 'You joined this campus society!' : 'Left club.', 'info');
        await loadClubs();
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Create Club Modal
function openCreateClubModal() {
    document.getElementById('clubName').value = '';
    document.getElementById('clubDescription').value = '';
    openModal('createClubModal');
}

async function handleCreateClubSubmit(e) {
    e.preventDefault();
    const payload = {
        name: document.getElementById('clubName').value.trim(),
        description: document.getElementById('clubDescription').value.trim(),
        category: document.getElementById('clubCategory').value
    };

    try {
        const res = await API.post('/clubs', payload);
        showToast(res.message, 'success');
        closeModal('createClubModal');
        await loadClubs();
    } catch (err) {
        showToast(err.message, 'error');
    }
}
