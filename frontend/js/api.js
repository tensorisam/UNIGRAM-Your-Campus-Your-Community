// UniGram API Client

const API = {
    BASE_URL: '/api',

    getToken() {
        return localStorage.getItem('unigram_token') || '';
    },

    setToken(token) {
        if (token) {
            localStorage.setItem('unigram_token', token);
        } else {
            localStorage.removeItem('unigram_token');
        }
    },

    async request(endpoint, options = {}) {
        const url = `${this.BASE_URL}${endpoint}`;
        const headers = options.headers || {};

        const token = this.getToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        if (!(options.body instanceof FormData)) {
            headers['Content-Type'] = 'application/json';
        }

        options.headers = headers;

        try {
            const response = await fetch(url, options);
            const data = await response.json().catch(() => ({}));

            if (!response.ok) {
                const errorMsg = data.detail || data.message || 'An unexpected error occurred.';
                if (response.status === 401) {
                    this.setToken(null);
                    window.dispatchEvent(new CustomEvent('unigram_auth_expired'));
                }
                throw new Error(errorMsg);
            }

            return data;
        } catch (err) {
            console.error(`API Error [${endpoint}]:`, err);
            throw err;
        }
    },

    get(endpoint) {
        return this.request(endpoint, { method: 'GET' });
    },

    post(endpoint, body) {
        return this.request(endpoint, {
            method: 'POST',
            body: body instanceof FormData ? body : JSON.stringify(body)
        });
    },

    put(endpoint, body) {
        return this.request(endpoint, {
            method: 'PUT',
            body: body instanceof FormData ? body : JSON.stringify(body)
        });
    },

    delete(endpoint) {
        return this.request(endpoint, { method: 'DELETE' });
    },

    async uploadFile(file, folder = 'posts') {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', folder);
        return this.request('/upload', {
            method: 'POST',
            body: formData
        });
    }
};

// Global Toast System
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    
    let icon = 'fa-info-circle text-primary';
    if (type === 'success') icon = 'fa-circle-check text-success';
    if (type === 'error')   icon = 'fa-circle-exclamation text-danger';

    toast.innerHTML = `
        <i class="fa-solid ${icon}"></i>
        <span>${message}</span>
    `;

    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(50px)';
        toast.style.transition = 'all 0.3s ease';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}
