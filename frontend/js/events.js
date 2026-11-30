// UniGram Campus Events Module

let activeEventCategory = 'All';

async function loadCampusEvents(category = 'All') {
    activeEventCategory = category;
    const grid = document.getElementById('eventsGridContainer');
    if (!grid) return;

    grid.innerHTML = '<div class="spinner text-center p-4" style="grid-column: 1/-1;"></div>';

    try {
        const res = await API.get(`/events?category=${encodeURIComponent(category)}`);
        State.events = (res && Array.isArray(res.events)) ? res.events : [];

        if (!State.events.length) {
            grid.innerHTML = `
                <div class="card p-4 text-center" style="grid-column: 1/-1; padding: 40px 20px;">
                    <i class="fa-solid fa-calendar-xmark text-muted" style="font-size: 3rem; margin-bottom: 12px;"></i>
                    <h3>No Events in this Category</h3>
                    <p class="text-muted">Host a workshop, hackathon, or cultural evening for your university community!</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = State.events.map(ev => `
            <div class="card event-card-full" style="border-radius: var(--radius-lg); overflow: hidden; display: flex; flex-direction: column;">
                <div style="position: relative; height: 180px; background: #000;">
                    <img src="${ev.poster_url || 'https://images.unsplash.com/photo-1511578314322-379afb476865?w=800'}" alt="${escapeHtml(ev.title)}" style="width: 100%; height: 100%; object-fit: cover;">
                    <span class="badge badge-verified" style="position: absolute; top: 12px; left: 12px;">${escapeHtml(ev.category)}</span>
                </div>
                <div style="padding: 20px; display: flex; flex-direction: column; flex: 1; gap: 8px;">
                    <div style="display: flex; align-items: center; gap: 8px; color: var(--primary); font-size: 0.82rem; font-weight: 700;">
                        <i class="fa-solid fa-calendar-day"></i>
                        <span>${escapeHtml(ev.date)} • ${escapeHtml(ev.time)}</span>
                    </div>
                    <h3 style="font-size: 1.15rem; margin-top: 2px;">${escapeHtml(ev.title)}</h3>
                    <div style="font-size: 0.82rem; color: var(--text-muted); display: flex; align-items: center; gap: 6px;">
                        <i class="fa-solid fa-location-dot"></i>
                        <span>${escapeHtml(ev.venue)}</span>
                    </div>
                    <p style="font-size: 0.88rem; color: var(--text-main); line-height: 1.5; margin: 8px 0; flex: 1;">
                        ${escapeHtml(ev.description)}
                    </p>
                    <div style="display: flex; align-items: center; justify-content: space-between; border-top: 1px solid var(--border-color); padding-top: 14px; margin-top: auto;">
                        <span style="font-size: 0.82rem; color: var(--text-muted); font-weight: 600;">
                            <i class="fa-solid fa-users text-primary"></i> ${ev.participants_count || 0} Going
                        </span>
                        <div style="display:flex; gap: 8px;">
                            ${ev.registration_link ? `<a href="${ev.registration_link}" target="_blank" class="btn btn-secondary btn-sm">External Link</a>` : ''}
                            <button class="btn ${ev.is_registered ? 'btn-secondary' : 'btn-primary'} btn-sm" onclick="toggleEventRsvp(${ev.id})">
                                <i class="fa-solid ${ev.is_registered ? 'fa-check' : 'fa-calendar-plus'}"></i>
                                ${ev.is_registered ? 'Going' : 'RSVP Going'}
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `).join('');

        // Also update Desktop Sidebar widget
        renderSidebarEventsWidget(State.events.slice(0, 3));

    } catch (err) {
        console.error('Error loading events:', err);
        grid.innerHTML = `
            <div class="card p-4 text-center" style="grid-column: 1/-1; padding: 40px 20px;">
                <i class="fa-solid fa-triangle-exclamation text-danger" style="font-size: 2.5rem; margin-bottom: 12px;"></i>
                <h3>Unable to load events</h3>
                <p class="text-muted">${escapeHtml(err.message || 'Please try again.')}</p>
                <button class="btn btn-primary btn-sm mt-3" onclick="loadCampusEvents('${category}')">Retry</button>
            </div>
        `;
    }
}

function filterEvents(cat) {
    document.querySelectorAll('.event-cat-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-cat') === cat);
    });
    loadCampusEvents(cat);
}

async function toggleEventRsvp(eventId) {
    try {
        const res = await API.post(`/events/${eventId}/rsvp`, {});
        showToast(res.registered ? "You're attending this event!" : "RSVP removed.", 'success');
        await loadCampusEvents(activeEventCategory);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

function renderSidebarEventsWidget(events) {
    const list = document.getElementById('widgetEventsList');
    if (!list) return;

    if (!events.length) {
        list.innerHTML = '<p class="text-muted" style="font-size:0.8rem;">No events this week.</p>';
        return;
    }

    list.innerHTML = events.map(ev => {
        const d = new Date(ev.date);
        const day = isNaN(d.getDate()) ? '15' : d.getDate();
        const mon = isNaN(d.getMonth()) ? 'OCT' : d.toLocaleString('default', { month: 'short' });
        return `
            <div class="widget-event-item" onclick="navigateTo('events')" style="cursor:pointer;">
                <div class="event-date-box">
                    <span class="date-day">${day}</span>
                    <span class="date-mon">${mon}</span>
                </div>
                <div class="event-mini-info">
                    <span class="event-mini-title">${escapeHtml(ev.title)}</span>
                    <span class="event-mini-meta">${escapeHtml(ev.venue)}</span>
                </div>
            </div>
        `;
    }).join('');
}

// Create Event Modal
function openCreateEventModal() {
    document.getElementById('eventTitle').value = '';
    document.getElementById('eventDescription').value = '';
    document.getElementById('eventDate').value = '';
    document.getElementById('eventTime').value = '';
    document.getElementById('eventVenue').value = '';
    document.getElementById('eventRegLink').value = '';
    openModal('createEventModal');
}

async function handleCreateEventSubmit(e) {
    e.preventDefault();
    const payload = {
        title: document.getElementById('eventTitle').value.trim(),
        description: document.getElementById('eventDescription').value.trim(),
        date: document.getElementById('eventDate').value,
        time: document.getElementById('eventTime').value.trim(),
        venue: document.getElementById('eventVenue').value.trim(),
        category: document.getElementById('eventCategory').value,
        registration_link: document.getElementById('eventRegLink').value.trim()
    };

    try {
        const res = await API.post('/events', payload);
        showToast(res.message, 'success');
        closeModal('createEventModal');
        await loadCampusEvents(activeEventCategory);
    } catch (err) {
        showToast(err.message, 'error');
    }
}

// Switch between Events & Clubs within the combined section
function switchEventsSubTab(subTab) {
    const isEvents = (subTab === 'events');
    const eventsView = document.getElementById('eventsSubView');
    const clubsView = document.getElementById('clubsSubView');
    const tabEvents = document.getElementById('tabEventsToggle');
    const tabClubs = document.getElementById('tabClubsToggle');

    if (eventsView) eventsView.style.display = isEvents ? 'block' : 'none';
    if (clubsView) clubsView.style.display = isEvents ? 'none' : 'block';
    if (tabEvents) tabEvents.classList.toggle('active', isEvents);
    if (tabClubs) tabClubs.classList.toggle('active', !isEvents);

    if (isEvents) {
        loadCampusEvents(activeEventCategory || 'All');
    } else {
        if (typeof loadClubs === 'function') {
            loadClubs();
        }
    }
}
