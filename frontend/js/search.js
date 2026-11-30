// UniGram Global Search & Discover Module

let currentSearchFilter = 'all';
let searchDebounceTimer = null;

function setSearchFilter(filter) {
    currentSearchFilter = filter;
    document.querySelectorAll('.filter-pill').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-filter') === filter);
    });
    performSearch();
}

function handleSearchInput(e) {
    const val = e.target.value.trim();
    document.getElementById('clearSearchBtn').style.display = val ? 'block' : 'none';

    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
        performSearch();
    }, 250);
}

function clearSearch() {
    const input = document.getElementById('globalSearchInput');
    input.value = '';
    document.getElementById('clearSearchBtn').style.display = 'none';
    performSearch();
}

function searchHashtag(tag) {
    navigateTo('discover');
    const input = document.getElementById('globalSearchInput');
    if (input) {
        input.value = `#${tag}`;
        document.getElementById('clearSearchBtn').style.display = 'block';
        performSearch();
    }
}

async function performSearch() {
    const input = document.getElementById('globalSearchInput');
    const q = input ? input.value.trim() : '';
    const resultsContainer = document.getElementById('searchResultsContainer');
    const defaultGrid = document.getElementById('discoverDefaultGrid');

    if (!q) {
        if (resultsContainer) resultsContainer.innerHTML = '';
        if (defaultGrid) defaultGrid.style.display = 'block';
        await loadTrendingSpotlight();
        return;
    }

    if (defaultGrid) defaultGrid.style.display = 'none';
    resultsContainer.innerHTML = '<div class="spinner text-center p-4"></div>';

    try {
        const res = await API.get(`/search?q=${encodeURIComponent(q)}&filter_type=${currentSearchFilter}`);

        let html = '';

        // Users Section
        if (res.users && res.users.length > 0) {
            html += `
                <div class="search-category-block">
                    <h4 class="section-title"><i class="fa-solid fa-user-graduate text-primary"></i> Students & Faculty</h4>
                    <div class="search-users-grid">
                        ${res.users.map(u => `
                            <div class="card p-3 suggested-user-item" onclick="navigateToProfileByUsername('${u.username}')">
                                <div class="suggested-user-info">
                                    <img src="${u.avatar || '/uploads/avatars/default.png'}" class="avatar-md">
                                    <div class="suggested-user-meta">
                                        <span class="suggested-name">${u.full_name}</span>
                                        <span class="suggested-dept">${u.department} • ${u.year}</span>
                                    </div>
                                </div>
                                <button class="btn btn-secondary btn-sm">View</button>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        // Clubs Section
        if (res.clubs && res.clubs.length > 0) {
            html += `
                <div class="search-category-block mt-4">
                    <h4 class="section-title"><i class="fa-solid fa-people-group text-accent"></i> Campus Clubs</h4>
                    <div class="clubs-grid">
                        ${res.clubs.map(c => `
                            <div class="card p-3 club-card">
                                <h4>${c.name}</h4>
                                <p class="text-muted" style="font-size:0.85rem; margin:6px 0;">${c.description}</p>
                                <span class="badge badge-verified">${c.members_count} Members</span>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        // Events Section
        if (res.events && res.events.length > 0) {
            html += `
                <div class="search-category-block mt-4">
                    <h4 class="section-title"><i class="fa-solid fa-calendar-star text-success"></i> Campus Events</h4>
                    <div class="events-grid">
                        ${res.events.map(e => `
                            <div class="card p-3 event-card">
                                <h4>${e.title}</h4>
                                <p class="text-muted" style="font-size:0.85rem; margin:6px 0;">${e.venue} • ${e.date} ${e.time}</p>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        // Posts Section
        if (res.posts && res.posts.length > 0) {
            html += `
                <div class="search-category-block mt-4">
                    <h4 class="section-title"><i class="fa-solid fa-images text-indigo"></i> Campus Posts</h4>
                    <div class="posts-stream">
                        ${res.posts.map(p => renderPostCardHtml(p)).join('')}
                    </div>
                </div>
            `;
        }

        if (!html) {
            resultsContainer.innerHTML = `
                <div class="card p-4 text-center" style="padding: 40px 20px;">
                    <i class="fa-solid fa-magnifying-glass text-muted" style="font-size: 2.5rem; margin-bottom: 12px;"></i>
                    <h4>No results found for "${escapeHtml(q)}"</h4>
                    <p class="text-muted">Try searching with a different keyword, department, or #hashtag.</p>
                </div>
            `;
        } else {
            resultsContainer.innerHTML = html;
        }

    } catch (err) {
        resultsContainer.innerHTML = '<p class="text-danger p-3">Search request failed.</p>';
    }
}

// Trending Spotlight
async function loadTrendingSpotlight() {
    const grid = document.getElementById('exploreMediaGrid');
    if (!grid) return;

    try {
        const res = await API.get('/discover/trending');
        const posts = (res && Array.isArray(res.trending_posts)) ? res.trending_posts : [];
        if (posts.length > 0) {
            grid.innerHTML = posts.map(p => `
                <div class="explore-grid-item" onclick="navigateToProfileByUsername('${escapeHtml(p.username)}')">
                    <img src="${(p.media && p.media.length > 0) ? p.media[0].media_url : 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=600'}" alt="Trending">
                    <div class="explore-item-overlay">
                        <span><i class="fa-solid fa-heart"></i> ${p.likes_count || 0}</span>
                        <span><i class="fa-solid fa-comment"></i> ${p.comments_count || 0}</span>
                    </div>
                </div>
            `).join('');
        } else {
            const defaultSpotlights = [
                { img: 'https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=600', title: 'Campus Life', likes: 42, comments: 8, user: 'alex_chen' },
                { img: 'https://images.unsplash.com/photo-1541339907198-e08756dedf3f?w=600', title: 'Memorial Library', likes: 38, comments: 5, user: 'sarah_j' },
                { img: 'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=600', title: 'Student Startups', likes: 55, comments: 12, user: 'marcus_v' },
                { img: 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?w=600', title: 'Formula Racing', likes: 61, comments: 14, user: 'david_k' },
                { img: 'https://images.unsplash.com/photo-1434030216411-0b793f4b4173?w=600', title: 'Study Sessions', likes: 29, comments: 4, user: 'elena_r' },
                { img: 'https://images.unsplash.com/photo-1518770660439-4636190af475?w=600', title: 'Robotics Lab', likes: 73, comments: 19, user: 'alex_chen' }
            ];
            grid.innerHTML = defaultSpotlights.map(s => `
                <div class="explore-grid-item" onclick="navigateToProfileByUsername('${s.user}')">
                    <img src="${s.img}" alt="${s.title}">
                    <div class="explore-item-overlay">
                        <span><i class="fa-solid fa-heart"></i> ${s.likes}</span>
                        <span><i class="fa-solid fa-comment"></i> ${s.comments}</span>
                    </div>
                </div>
            `).join('');
        }
    } catch (err) {
        console.error('Error loading discover:', err);
    }
}
