class AuthManager {
    constructor() {
        this.token = localStorage.getItem('jwt_token');
        this.user = JSON.parse(localStorage.getItem('user_info') || 'null');
        this.checkAuthStatus();
        this.addLoginStyles();
    }

    isAuthenticated() {
        return !!this.token && !!this.user;
    }

    getAuthHeaders() {
        return this.token ? { Authorization: `Bearer ${this.token}` } : {};
    }

    async login(username, password) {
        if (!username || !password) throw new Error('Username and password are required');

        try {
            const response = await fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });

            const text = await response.text(); // read raw text once
            let data;
            try { data = JSON.parse(text); } 
            catch { 
                if (text.includes('Too many requests')) throw new Error('Too many requests. Please try again.');
                throw new Error('Server error. Please try again.');
            }

            if (!data.success) throw new Error(data.message || 'Login failed');

            this.token = data.token;
            this.user = data.user;
            localStorage.setItem('jwt_token', this.token);
            localStorage.setItem('user_info', JSON.stringify(this.user));
            this.showAuthenticatedUI();
            return { success: true, user: this.user };

        } catch (err) {
            console.error('Login error:', err);
            throw err;
        }
    }

    logout() {
        this.token = null;
        this.user = null;
        localStorage.removeItem('jwt_token');
        localStorage.removeItem('user_info');
        this.showLoginModal();
    }

    checkAuthStatus() {
        this.isAuthenticated() ? this.showAuthenticatedUI() : this.showLoginModal();
    }

    showLoginModal() {
        document.getElementById('loginSection')?.style.setProperty('display','block');
        document.getElementById('dashboard')?.style.setProperty('display','none');
        document.querySelector('.container')?.style.setProperty('display','block');
    }

    showAuthenticatedUI() {
        document.getElementById('loginModal')?.style.setProperty('display','none');
        document.getElementById('loginSection')?.style.setProperty('display','none');
        document.getElementById('dashboard')?.style.setProperty('display','grid');
        document.querySelector('.container')?.style.setProperty('display','block');

        if (window.dashboard?.loadSessions) setTimeout(() => window.dashboard.loadSessions(), 100);
        this.updateUserInfo();
    }

    updateUserInfo() {
        if (!this.user) return;
        const header = document.querySelector('.dashboard-header');
        if (!header || document.getElementById('userInfo')) return;

        const html = `
        <div id="userInfo" class="user-info">
            <span class="user-name">👤 ${this.user.username}</span>
            <span class="user-role">${this.user.role}</span>
            <button id="logoutBtn" class="logout-btn">Logout</button>
        </div>`;
        header.insertAdjacentHTML('beforeend', html);
        document.getElementById('logoutBtn').addEventListener('click', () => this.logout());
    }

    addLoginStyles() {
        const styles = `<style>
        /* আপনার স্টাইল কোড এখানে থাকবে */
        </style>`;
        document.head.insertAdjacentHTML('beforeend', styles);
    }

    async apiRequest(url, options = {}) {
        try {
            const headers = { 'Content-Type': 'application/json', ...this.getAuthHeaders(), ...options.headers };
            const response = await fetch(url, { ...options, headers });
            const text = await response.text();
            let data;
            try { data = JSON.parse(text); } catch { data = null; }

            if (response.status === 401) { this.logout(); throw new Error('Authentication expired. Please login again.'); }
            if (response.status === 429) throw new Error('Too many requests. Please try again.');
            if (!response.ok) throw new Error(data?.message || 'Server error. Please try again.');

            return data;
        } catch (err) {
            console.error('API request error:', err);
            throw err;
        }
    }
}

document.addEventListener('DOMContentLoaded', () => { window.authManager = new AuthManager(); });

window.login = async function() {
    const username = document.querySelector('#loginSection #username')?.value || '';
    const password = document.querySelector('#loginSection #password')?.value || '';
    const loginError = document.getElementById('loginError');
    loginError.style.display = 'none';
    loginError.textContent = '';

    try { await window.authManager.login(username.trim(), password.trim()); }
    catch (err) { loginError.textContent = err.message || 'Login failed'; loginError.style.display='block'; }
};
