/* ==========================================================================
   🏀 Court Crew v2 — App Logic
   Auth + Router + Games + Players + Payments + Stats + Admin
   ========================================================================== */

// ==========================================================================
// Config
// ==========================================================================
const SUPABASE_URL = 'https://kewsfgnfeoeoavfrnhlk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_0zmr_ety8CyDPmyXF2Kl9g_vGhjVgL4';

let sb = null;

// ==========================================================================
// Helpers
// ==========================================================================
function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function fmtDate(d) {
    if (!d) return '';
    const dt = new Date(d);
    return dt.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

function showToast(msg, type = 'success') {
    const container = $('#toastContainer');
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => { toast.remove(); }, 4000);
}

function showModal(id) { $(`#${id}`).hidden = false; }
function hideModal(id) { $(`#${id}`).hidden = true; }

// Close modals on overlay click
$$('.modal-overlay').forEach(ov => {
    ov.addEventListener('click', (e) => { if (e.target === ov) ov.hidden = true; });
});

// ==========================================================================
// Supabase Init
// ==========================================================================
function initSupabase() {
    if (!window.supabase) {
        showToast('⚠️ Supabase SDK failed to load — refresh the page', 'error');
        return false;
    }
    try {
        sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
        console.log('✅ Supabase client ready');
        return true;
    } catch (err) {
        console.error('Supabase init error:', err);
        showToast('⚠️ Failed to init Supabase: ' + err.message, 'error');
        return false;
    }
}

// ==========================================================================
// Auth
// ==========================================================================
const Auth = {
    async user() {
        if (!sb) return null;
        const { data } = await sb.auth.getUser();
        return data?.user || null;
    },

    async profile() {
        const u = await this.user();
        if (!u) return null;
        const { data } = await sb.from('profiles').select('*').eq('id', u.id).single();
        return data || null;
    },

    async isAdmin() {
        const p = await this.profile();
        return p?.role === 'admin';
    },

    async signIn(email, password) {
        return await sb.auth.signInWithPassword({ email, password });
    },

    async signUp(email, password, name) {
        return await sb.auth.signUp({
            email,
            password,
            options: { data: { name } }
        });
    },

    async signOut() {
        return await sb.auth.signOut();
    },

    onStateChange(cb) {
        sb.auth.onAuthStateChange(cb);
    }
};

// ==========================================================================
// Router
// ==========================================================================
const Router = {
    current: '',

    navigate(hash) {
        location.hash = hash;
    },

    getPath() {
        const h = location.hash.slice(1) || '/';
        // Parse /players/:id
        if (h.startsWith('/players/') && h.split('/').length === 3) {
            return { page: 'player', param: h.split('/')[2] };
        }
        return { page: h.slice(1) || 'home', param: null };
    },

    async handle() {
        const { page, param } = this.getPath();
        this.current = page;

        // Show/hide pages
        $$('.page').forEach(p => p.hidden = true);

        // Update nav active
        $$('[data-nav]').forEach(b => b.classList.remove('active'));
        const navBtn = $(`[data-nav="${page}"]`);
        if (navBtn) navBtn.classList.add('active');

        // Update header
        await updateHeader();

        // Route
        switch (page) {
            case 'home':       return renderHome();
            case 'login':      return renderLogin();
            case 'register':   return renderRegister();
            case 'dashboard':  return renderDashboard();
            case 'profile':    return renderMyProfile();
            case 'player':     return renderPlayerProfile(param);
            case 'players':    return renderPlayersList();
            case 'stats':      return renderStats();
            case 'admin':      return renderAdmin();
            default:           return renderHome();
        }
    }
};

// ==========================================================================
// Header
// ==========================================================================
async function updateHeader() {
    const user = await Auth.user();
    const profile = await Auth.profile();
    const isAdmin = profile?.role === 'admin';
    const el = $('#headerUser');
    const adminNav = $('[data-nav="admin"]');

    // Show/hide admin nav
    if (adminNav) adminNav.hidden = !isAdmin;

    if (user && profile) {
        const initials = profile.name ? profile.name[0].toUpperCase() : '?';
        el.innerHTML = `
            <a href="#/profile" class="header-user-btn" title="My Profile">
                <span class="user-avatar-sm">${initials}</span>
                <span class="user-name-sm">${profile.name}</span>
            </a>
            <a href="#/profile" class="btn btn-sm">Edit Profile</a>
            <button class="btn btn-sm" id="logoutBtn">Logout</button>
        `;
        $('#logoutBtn').addEventListener('click', async () => {
            await Auth.signOut();
            showToast('Logged out');
            Router.navigate('/');
        });
    } else {
        el.innerHTML = `
            <a href="#/login" class="btn btn-sm">Login</a>
            <a href="#/register" class="btn btn-sm btn-primary">Register</a>
        `;
    }
}

// ==========================================================================
// Auth Guard — returns true if logged in, else redirects to login
// ==========================================================================
async function requireAuth() {
    const user = await Auth.user();
    if (!user) {
        showToast('Please login first', 'error');
        Router.navigate('/login');
        return false;
    }
    return true;
}

// ==========================================================================
// PAGE: Home
// ==========================================================================
async function renderHome() {
    $('#page-home').hidden = false;

    // CTA button text depends on auth
    const user = await Auth.user();
    $('#homeCta').textContent = user ? 'View Upcoming Games' : 'View Upcoming Games';
    $('#homeCta').href = user ? '#/dashboard' : '#/dashboard';

    // Load upcoming games preview
    await loadHomeGames();
}

async function loadHomeGames() {
    if (!sb) {
        $('#homeGamesList').innerHTML = '<p class="empty-state">⚠️ Cannot connect to database</p>';
        return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const { data } = await sb
        .from('games')
        .select('*, venues(name, booking_url), profiles!games_organizer_id_fkey(name), registrations(*), payments(*)')
        .eq('status', 'upcoming')
        .gte('game_date', today)
        .order('game_date')
        .limit(10);

    if (!data?.length) {
        $('#homeGamesList').innerHTML = '<p class="empty-state">No upcoming games. <a href="#/login">Login</a> to create one!</p>';
        return;
    }
    renderGameCards('homeGamesList', data, true);
}

// ==========================================================================
// PAGE: Login
// ==========================================================================
function renderLogin() {
    $('#page-login').hidden = false;
    $('#loginEmail').focus();
}

$('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim();
    const password = $('#loginPassword').value;
    const errEl = $('#loginError');
    const btn = $('#loginSubmit');

    errEl.hidden = true;
    btn.textContent = 'Logging in...';
    btn.disabled = true;

    const { error } = await Auth.signIn(email, password);
    if (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        btn.textContent = 'Login';
        btn.disabled = false;
        return;
    }

    showToast('Welcome back! 🏀');
    Router.navigate('/dashboard');
    btn.textContent = 'Login';
    btn.disabled = false;
});

// ==========================================================================
// PAGE: Register
// ==========================================================================
function renderRegister() {
    $('#page-register').hidden = false;
    $('#regName').focus();
}

$('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#regName').value.trim();
    const email = $('#regEmail').value.trim();
    const password = $('#regPassword').value;
    const confirm = $('#regPasswordConfirm').value;
    const errEl = $('#regError');
    const successEl = $('#regSuccess');
    const btn = $('#regSubmit');

    errEl.hidden = true;
    successEl.hidden = true;

    if (password !== confirm) {
        errEl.textContent = 'Passwords do not match';
        errEl.hidden = false;
        return;
    }

    if (password.length < 6) {
        errEl.textContent = 'Password must be at least 6 characters';
        errEl.hidden = false;
        return;
    }

    btn.textContent = 'Creating account...';
    btn.disabled = true;

    const { data, error } = await Auth.signUp(email, password, name);
    if (error) {
        errEl.textContent = error.message;
        errEl.hidden = false;
        btn.textContent = 'Create Account';
        btn.disabled = false;
        return;
    }

    if (data?.user?.identities?.length === 0) {
        errEl.textContent = 'An account with this email already exists.';
        errEl.hidden = false;
        btn.textContent = 'Create Account';
        btn.disabled = false;
        return;
    }

    // Check if email confirmation is required
    if (data?.user && !data.session) {
        successEl.textContent = '✅ Account created! Check your email for a confirmation link, then login.';
        successEl.hidden = false;
    } else {
        showToast('Account created! Welcome to Court Crew 🏀');
        Router.navigate('/dashboard');
    }

    btn.textContent = 'Create Account';
    btn.disabled = false;
    $('#regPassword').value = '';
    $('#regPasswordConfirm').value = '';
});

// ==========================================================================
// PAGE: Dashboard
// ==========================================================================
async function renderDashboard() {
    if (!(await requireAuth())) return;
    $('#page-dashboard').hidden = false;
    await loadDashboardGames();
}

// Dashboard tab switching
$$('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tabGroup = btn.closest('.tab-nav');
        tabGroup.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const contentGroup = btn.closest('main') || btn.closest('.page');
        if (contentGroup) {
            contentGroup.querySelectorAll('.dtab-content').forEach(c => c.hidden = true);
            const target = contentGroup.querySelector(`#dtab-${btn.dataset.dtab}`);
            if (target) target.hidden = false;
        }

        if (btn.dataset.dtab === 'games') loadDashboardGames();
        if (btn.dataset.dtab === 'players') loadDashboardPlayers();
        if (btn.dataset.dtab === 'stats') loadDashboardStats();
    });
});

// Admin tab switching
$$('#adminTabs .tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        $$('#adminTabs .tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        $$('#page-admin .dtab-content').forEach(c => c.hidden = true);
        $(`#atab-${btn.dataset.atab}`).hidden = false;

        if (btn.dataset.atab === 'a-players') loadAdminPlayers();
        if (btn.dataset.atab === 'a-games') loadAdminGames();
        if (btn.dataset.atab === 'a-venues') loadAdminVenues();
    });
});

async function loadDashboardGames() {
    if (!sb) { $('#gamesList').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }
    const today = new Date().toISOString().slice(0, 10);

    const { data: upcoming } = await sb
        .from('games')
        .select('*, venues(name, booking_url), profiles!games_organizer_id_fkey(name), registrations(*), payments(*)')
        .eq('status', 'upcoming')
        .gte('game_date', today)
        .order('game_date');

    const { data: past } = await sb
        .from('games')
        .select('*, venues(name, booking_url), profiles!games_organizer_id_fkey(name), registrations(*), payments(*)')
        .in('status', ['completed', 'cancelled'])
        .order('game_date', { ascending: false })
        .limit(20);

    renderGameCards('gamesList', upcoming || []);
    renderGameCards('pastGamesList', past || []);
}

function renderGameCards(containerId, games, isHome = false) {
    const el = $(`#${containerId}`);
    if (!games.length) {
        el.innerHTML = '<p class="empty-state">No games yet.</p>';
        return;
    }

    el.innerHTML = games.map(g => {
        const regs = g.registrations || [];
        const inPlayers = regs.filter(r => r.status === 'in');
        const paidCount = (g.payments || []).filter(p => p.is_paid).length;
        const venueName = g.venues?.name || 'TBD';
        const venueUrl = g.venues?.booking_url || '#';
        const orgName = g.profiles?.name || 'Unknown';
        const costText = g.cost_per_player > 0 ? `RM${g.cost_per_player}/person` : 'Free';

        const playerChips = inPlayers.slice(0, 6).map(r => {
            const nm = r.is_guest ? (r.guest_name + ' 🧑') : 'Player';
            return `<span class="player-chip"><span class="dot ${r.is_guest ? 'dot-guest' : 'dot-in'}"></span>${nm}</span>`;
        }).join('');

        const more = inPlayers.length > 6 ? `<span class="player-chip">+${inPlayers.length - 6}</span>` : '';

        return `
        <div class="game-card" onclick="App.openGameDetail(${g.id})">
            <div class="game-card-top">
                <div>
                    <div class="game-card-title">${g.title} @ ${venueName}</div>
                    <div class="game-card-date">${fmtDate(g.game_date)} · ${g.game_time?.slice(0,5) || '20:00'}</div>
                </div>
                <span class="game-card-badge badge-${g.status}">${g.status}</span>
            </div>
            <div class="game-card-meta">
                <span>👤 ${inPlayers.length} players</span>
                <span>💰 ${paidCount}/${inPlayers.length} paid · ${costText}</span>
                <span>📌 ${orgName}</span>
            </div>
            <div class="game-card-players">${playerChips}${more}</div>
        </div>`;
    }).join('');
}

async function loadDashboardPlayers() {
    if (!sb) { $('#playersGrid').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }
    const { data } = await sb.from('profiles').select('*').eq('is_active', true).order('name');
    renderPlayerGrid('playersGrid', data || [], true);
}

function renderPlayerGrid(containerId, players, clickable = false) {
    const el = $(`#${containerId}`);
    if (!players.length) { el.innerHTML = '<p class="empty-state">No players yet.</p>'; return; }

    el.innerHTML = players.map(p => `
        <div class="player-card ${clickable ? 'player-card-clickable' : ''}" ${clickable ? `onclick="Router.navigate('/players/${p.id}')"` : ''}>
            <div class="player-avatar">${(p.name || '?')[0].toUpperCase()}</div>
            <div class="player-info">
                <div class="player-name">${p.name}</div>
                <div class="player-meta">
                    #${p.jersey_num || '-'} · ${p.position || 'Any'}
                    ${p.height_cm ? ' · ' + p.height_cm + 'cm' : ''}
                    ${p.phone ? ' · ' + p.phone : ''}
                </div>
            </div>
        </div>
    `).join('');
}

async function loadDashboardStats() {
    if (!sb) { $('#statsTable').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }
    await renderStatsData('statsTable');
}

// ==========================================================================
// PAGE: Players List (public)
// ==========================================================================
async function renderPlayersList() {
    $('#page-players').hidden = false;
    if (!sb) { $('#playersGridPublic').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }
    const { data } = await sb.from('profiles').select('*').eq('is_active', true).order('name');
    renderPlayerGrid('playersGridPublic', data || [], true);
}

// ==========================================================================
// PAGE: Stats (public)
// ==========================================================================
async function renderStats() {
    $('#page-stats').hidden = false;
    if (!sb) { $('#statsTablePublic').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }
    await renderStatsData('statsTablePublic');
}

async function renderStatsData(containerId) {
    const { data: regs } = await sb
        .from('registrations')
        .select('user_id, is_guest, points, games!inner(game_date)')
        .eq('status', 'in')
        .not('user_id', 'is', null);

    const { data: profiles } = await sb.from('profiles').select('*').eq('is_active', true);
    if (!regs?.length || !profiles?.length) {
        $(`#${containerId}`).innerHTML = '<p class="empty-state">No data yet.</p>';
        return;
    }

    const stats = {};
    profiles.forEach(p => { stats[p.id] = { name: p.name, games: 0, totalPts: 0, best: 0 }; });
    regs.forEach(r => {
        if (!stats[r.user_id]) return;
        stats[r.user_id].games++;
        const pts = r.points || 0;
        stats[r.user_id].totalPts += pts;
        if (pts > stats[r.user_id].best) stats[r.user_id].best = pts;
    });

    const sorted = Object.values(stats).filter(s => s.games > 0).sort((a, b) => b.totalPts - a.totalPts);
    if (!sorted.length) {
        $(`#${containerId}`).innerHTML = '<p class="empty-state">Stats will show here once games are recorded.</p>';
        return;
    }

    $(`#${containerId}`).innerHTML = `
        <table class="stats-table">
            <thead><tr><th>#</th><th>Player</th><th>Games</th><th>Total Pts</th><th>Avg</th><th>Best</th></tr></thead>
            <tbody>${sorted.map((s, i) => `
                <tr>
                    <td class="stats-rank">${i + 1}</td>
                    <td style="font-weight:600">${s.name}</td>
                    <td>${s.games}</td>
                    <td>${s.totalPts}</td>
                    <td>${(s.totalPts / s.games).toFixed(1)}</td>
                    <td>${s.best}</td>
                </tr>
            `).join('')}</tbody>
        </table>
    `;
}

// ==========================================================================
// PAGE: My Profile
// ==========================================================================
async function renderMyProfile() {
    if (!(await requireAuth())) return;
    $('#page-profile').hidden = false;

    const p = await Auth.profile();
    if (!p) { $('#profileContent').innerHTML = '<p class="empty-state">Profile not found.</p>'; return; }

    const gameCount = await getPlayerGameCount(p.id);
    const totalPts = await getPlayerTotalPts(p.id);

    $('#profileContent').innerHTML = `
        <div class="profile-card">
            <div class="profile-avatar-lg">${(p.name || '?')[0].toUpperCase()}</div>
            ${p.avatar_url ? `<img src="${p.avatar_url}" alt="avatar" class="profile-avatar-img">` : ''}
            <h2>${p.name}</h2>
            ${p.role === 'admin' ? '<span class="badge-admin">Admin</span>' : ''}
            <div class="profile-meta">
                ${p.position !== 'Any' ? `<span>🏀 ${p.position}</span>` : ''}
                ${p.jersey_num ? `<span>👕 #${p.jersey_num}</span>` : ''}
                ${p.height_cm ? `<span>📏 ${p.height_cm}cm</span>` : ''}
                ${p.phone ? `<span>📱 ${p.phone}</span>` : ''}
            </div>
            <div class="profile-stats-row">
                <div class="profile-stat"><strong>${gameCount}</strong> Games</div>
                <div class="profile-stat"><strong>${totalPts}</strong> Total Pts</div>
            </div>
            ${p.payment_qr_url ? `
                <div class="profile-qr">
                    <h4>Your Payment QR</h4>
                    <img src="${p.payment_qr_url}" alt="Payment QR" class="qr-img">
                </div>
            ` : '<p class="empty-state" style="padding:12px">No payment QR uploaded yet. Add one so people can pay you easily!</p>'}
            <button class="btn btn-primary btn-full" onclick="App.openEditProfile()">Edit Profile</button>
        </div>

        <div class="profile-edit" id="profileEditForm" hidden>
            <h3>Edit Profile</h3>
            <form id="profileForm" class="auth-form">
                <label>Name</label>
                <input type="text" id="profName" value="${escHtml(p.name)}" required>
                <label>Phone</label>
                <input type="tel" id="profPhone" value="${escHtml(p.phone || '')}">
                <label>Height (cm)</label>
                <input type="number" id="profHeight" value="${p.height_cm || ''}" min="100" max="250">
                <label>Jersey Number</label>
                <input type="number" id="profJersey" value="${p.jersey_num || ''}" min="0" max="99">
                <label>Position</label>
                <select id="profPosition">
                    ${['Any','PG','SG','SF','PF','C'].map(pos => `<option value="${pos}" ${p.position === pos ? 'selected' : ''}>${pos === 'Any' ? 'Any' : pos + ' — ' + ({PG:'Point Guard',SG:'Shooting Guard',SF:'Small Forward',PF:'Power Forward',C:'Center'}[pos])}</option>`).join('')}
                </select>
                <label>Payment QR Code URL</label>
                <input type="url" id="profQR" value="${escHtml(p.payment_qr_url || '')}" placeholder="https://... (upload to Supabase Storage)">
                <label>Avatar URL</label>
                <input type="url" id="profAvatar" value="${escHtml(p.avatar_url || '')}" placeholder="https://... (upload to Supabase Storage)">
                <button type="submit" class="btn btn-primary btn-full">Save Changes</button>
                <button type="button" class="btn btn-full" onclick="$('#profileEditForm').hidden = true">Cancel</button>
            </form>
        </div>
    `;

    $('#profileForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const user = await Auth.user();
        if (!user) return;
        const payload = {
            name: $('#profName').value.trim(),
            phone: $('#profPhone').value.trim(),
            height_cm: parseInt($('#profHeight').value) || null,
            jersey_num: parseInt($('#profJersey').value) || null,
            position: $('#profPosition').value,
            payment_qr_url: $('#profQR').value.trim() || null,
            avatar_url: $('#profAvatar').value.trim() || null,
            updated_at: new Date().toISOString()
        };
        const { error } = await sb.from('profiles').update(payload).eq('id', user.id);
        if (error) { showToast('Error: ' + error.message, 'error'); return; }
        showToast('Profile updated!');
        $('#profileEditForm').hidden = true;
        renderMyProfile();
        updateHeader();
    });
}

async function getPlayerGameCount(userId) {
    const { count } = await sb.from('registrations')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId).eq('status', 'in');
    return count || 0;
}

async function getPlayerTotalPts(userId) {
    const { data } = await sb.from('registrations')
        .select('points').eq('user_id', userId).eq('status', 'in');
    return (data || []).reduce((sum, r) => sum + (r.points || 0), 0);
}

function escHtml(s) { return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// ==========================================================================
// PAGE: Public Player Profile
// ==========================================================================
async function renderPlayerProfile(userId) {
    $('#page-player').hidden = false;
    if (!sb) { $('#playerProfileContent').innerHTML = '<p class="empty-state" style="color:var(--red)">⚠️ Database not connected</p>'; return; }

    const { data: p } = await sb.from('profiles').select('*').eq('id', userId).single();
    if (!p) { $('#playerProfileContent').innerHTML = '<p class="empty-state">Player not found.</p>'; return; }

    const gameCount = await getPlayerGameCount(p.id);
    const totalPts = await getPlayerTotalPts(p.id);

    $('#playerProfileContent').innerHTML = `
        <div class="profile-card">
            <div class="profile-avatar-lg">${(p.name || '?')[0].toUpperCase()}</div>
            ${p.avatar_url ? `<img src="${p.avatar_url}" alt="avatar" class="profile-avatar-img">` : ''}
            <h2>${p.name}</h2>
            ${p.role === 'admin' ? '<span class="badge-admin">Admin</span>' : ''}
            <div class="profile-meta">
                ${p.position !== 'Any' ? `<span>🏀 ${p.position}</span>` : ''}
                ${p.jersey_num ? `<span>👕 #${p.jersey_num}</span>` : ''}
                ${p.height_cm ? `<span>📏 ${p.height_cm}cm</span>` : ''}
            </div>
            <div class="profile-stats-row">
                <div class="profile-stat"><strong>${gameCount}</strong> Games</div>
                <div class="profile-stat"><strong>${totalPts}</strong> Total Pts</div>
            </div>
            ${p.payment_qr_url ? `
                <div class="profile-qr">
                    <h4>Payment QR</h4>
                    <img src="${p.payment_qr_url}" alt="Payment QR" class="qr-img">
                </div>
            ` : ''}
        </div>
    `;
}

// ==========================================================================
// Create / Edit Game Modal
// ==========================================================================
$('#closeGameModal').addEventListener('click', () => hideModal('gameModal'));

async function openCreateGameModal() {
    if (!(await requireAuth())) return;
    await loadVenueOptions();
    await loadPayerOptions();
    $('#editGameId').value = '';
    $('#gameModalTitle').textContent = 'Create Game';
    $('#gameFormSubmit').textContent = 'Create Game';
    $('#gameTotalFee').value = 0;
    $('#costPreview').hidden = true;

    // Default: next Wednesday
    const d = new Date();
    d.setDate(d.getDate() + ((3 + 7 - d.getDay()) % 7 || 7));
    $('#gameDate').value = d.toISOString().slice(0, 10);
    $('#gameTime').value = '20:00';
    $('#gameForm').reset();
    showModal('gameModal');
}

async function openEditGameModal(gameId) {
    if (!(await requireAuth())) return;
    const { data: game } = await sb.from('games').select('*').eq('id', gameId).single();
    if (!game) return;

    const user = await Auth.user();
    const profile = await Auth.profile();
    if (game.organizer_id !== user?.id && profile?.role !== 'admin') {
        showToast('Only the organizer can edit this game', 'error');
        return;
    }

    await loadVenueOptions();
    await loadPayerOptions();
    $('#editGameId').value = game.id;
    $('#gameModalTitle').textContent = 'Edit Game';
    $('#gameFormSubmit').textContent = 'Update Game';
    $('#gameVenue').value = game.venue_id || '';
    $('#gameDate').value = game.game_date;
    $('#gameTime').value = game.game_time?.slice(0, 5) || '20:00';
    $('#gameTotalFee').value = game.total_court_fee || 0;
    $('#gamePayer').value = game.payer_id || '';
    updateCostPreview();
    showModal('gameModal');
}

async function loadVenueOptions() {
    if (!sb) return;
    const { data } = await sb.from('venues').select('*').eq('is_active', true).order('name');
    const sel = $('#gameVenue');
    sel.innerHTML = '<option value="">Select venue...</option>';
    (data || []).forEach(v => {
        sel.innerHTML += `<option value="${v.id}">${v.name}</option>`;
    });
}

$('#gameVenue').addEventListener('change', async () => {
    const vid = $('#gameVenue').value;
    const preview = $('#venuePreview');
    if (!vid) { preview.hidden = true; return; }
    const { data } = await sb.from('venues').select('*').eq('id', vid).single();
    if (data) {
        $('#venuePreviewName').textContent = '📍 ' + data.name + (data.address ? ' — ' + data.address : '');
        if (data.booking_url) {
            $('#venuePreviewLink').href = data.booking_url;
            $('#venuePreviewLink').hidden = false;
        } else {
            $('#venuePreviewLink').hidden = true;
        }
        preview.hidden = false;
    }
});

async function loadPayerOptions() {
    if (!sb) return;
    const { data } = await sb.from('profiles').select('id,name').eq('is_active', true).order('name');
    const sel = $('#gamePayer');
    sel.innerHTML = '<option value="">Select payer...</option>';
    (data || []).forEach(p => {
        sel.innerHTML += `<option value="${p.id}">${p.name}</option>`;
    });
    // Default to current user
    const user = await Auth.user();
    if (user) sel.value = user.id;
}

$('#gameTotalFee').addEventListener('input', updateCostPreview);

async function updateCostPreview() {
    const fee = parseFloat($('#gameTotalFee').value) || 0;
    const preview = $('#costPreview');
    if (fee <= 0) { preview.hidden = true; return; }

    const gameId = $('#editGameId').value;
    let playerCount = 1;
    if (gameId) {
        const { count } = await sb.from('registrations')
            .select('*', { count: 'exact', head: true })
            .eq('game_id', gameId).eq('status', 'in');
        playerCount = (count || 0) + 1; // +1 for organizer
    }

    const perPlayer = playerCount > 0 ? (fee / playerCount) : fee;
    $('#costPreviewAmount').textContent = perPlayer.toFixed(2);
    $('#costPreviewCount').textContent = playerCount;
    preview.hidden = false;
}

$('#gameForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!(await requireAuth())) return;

    const user = await Auth.user();
    const editId = $('#editGameId').value;
    const venueId = $('#gameVenue').value;
    const payerId = $('#gamePayer').value;
    const totalFee = parseFloat($('#gameTotalFee').value) || 0;
    const gameDate = $('#gameDate').value;
    const gameTime = $('#gameTime').value || '20:00';

    if (!venueId) { showToast('Please select a venue', 'error'); return; }
    if (!payerId) { showToast('Please select a payer', 'error'); return; }

    const payload = {
        venue_id: parseInt(venueId),
        game_date: gameDate,
        game_time: gameTime,
        organizer_id: user.id,
        payer_id: payerId,
        total_court_fee: totalFee,
        cost_per_player: 0, // Will be recalculated when players join
        updated_at: new Date().toISOString()
    };

    let result;
    if (editId) {
        result = await sb.from('games').update(payload).eq('id', editId);
    } else {
        payload.title = 'Weekly Run';
        result = await sb.from('games').insert(payload);
    }

    if (result.error) { showToast('Error: ' + result.error.message, 'error'); return; }

    hideModal('gameModal');
    showToast(editId ? 'Game updated! 📝' : 'Game created! 🏀');
    await loadDashboardGames();
    await loadHomeGames();
});

// Expose functions for onclick
$('#createGameBtn').addEventListener('click', openCreateGameModal);

// ==========================================================================
// Game Detail Modal
// ==========================================================================
$('#closeDetailModal').addEventListener('click', () => hideModal('detailModal'));

async function openGameDetail(gameId) {
    if (!sb) { showToast('⚠️ Database not connected', 'error'); return; }

    const { data: game } = await sb
        .from('games')
        .select('*, venues(name, booking_url), organizer:organizer_id(name, payment_qr_url), payer:payer_id(name, payment_qr_url)')
        .eq('id', gameId).single();
    if (!game) return;

    const { data: regs } = await sb.from('registrations').select('*, profiles(name)').eq('game_id', gameId);
    const { data: payments } = await sb.from('payments').select('*').eq('game_id', gameId);
    const { data: allProfiles } = await sb.from('profiles').select('*').eq('is_active', true).order('name');

    const user = await Auth.user();
    const myProfile = await Auth.profile();
    const isOrganizer = user?.id === game.organizer_id;
    const isAdmin = myProfile?.role === 'admin';
    const canManage = isOrganizer || isAdmin;

    const regMap = {};
    (regs || []).forEach(r => { if (r.user_id) regMap[r.user_id] = r; });
    const payMap = {};
    (payments || []).forEach(p => { payMap[p.user_id] = p; });

    const inPlayers = (regs || []).filter(r => r.status === 'in');
    const inUserPlayers = inPlayers.filter(r => !r.is_guest);
    const guestPlayers = inPlayers.filter(r => r.is_guest);

    const costPer = game.cost_per_player || (inUserPlayers.length > 0 ? (game.total_court_fee / Math.max(inUserPlayers.length, 1)).toFixed(2) : 0);

    // Recalculate cost_per_player
    let currentCost = game.cost_per_player;
    if (game.total_court_fee > 0 && inUserPlayers.length > 0 && !currentCost) {
        currentCost = parseFloat((game.total_court_fee / inUserPlayers.length).toFixed(2));
    }

    const payerQr = game.payer?.payment_qr_url;

    $('#detailTitle').textContent = `${game.title} — ${fmtDate(game.game_date)}`;

    $('#detailBody').innerHTML = `
        <div class="detail-section">
            <p style="color:var(--text-secondary);font-size:0.88rem;line-height:1.6">
                📍 ${game.venues?.name || 'TBD'}<br>
                🕐 ${game.game_time?.slice(0,5) || '20:00'}<br>
                💰 RM${currentCost || '?'}/person · Total: RM${game.total_court_fee || 0}<br>
                📌 Organizer: ${game.organizer?.name || 'Unknown'} · Payer: ${game.payer?.name || 'Unknown'}
            </p>
            ${game.venues?.booking_url ? `
                <a href="${game.venues.booking_url}" target="_blank" class="court-link">🔗 Book Court ↗</a>
            ` : ''}
            ${canManage ? `
                <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
                    <button class="btn btn-sm" onclick="App.openEditGameModal(${game.id})">✏️ Edit</button>
                    <button class="btn btn-sm btn-out" onclick="App.transferOwnership(${game.id})">🔄 Transfer</button>
                    <button class="btn btn-sm btn-out" onclick="App.confirmCancelGame(${game.id})">❌ Cancel Game</button>
                </div>
            ` : ''}
        </div>

        ${payerQr ? `
        <div class="detail-section">
            <h4>💳 Pay to: ${game.payer?.name || 'Payer'}</h4>
            <img src="${payerQr}" alt="Payment QR" class="qr-img-detail">
        </div>
        ` : ''}

        <div class="detail-section">
            <h4>Players (${inUserPlayers.length})</h4>
            ${(allProfiles || []).map(p => {
                const reg = regMap[p.id];
                const pay = payMap[p.id];
                const active = reg && reg.status === 'in';
                const isMe = user?.id === p.id;
                const isPayer = user?.id === game.payer_id;

                return `
                <div class="detail-row">
                    <div class="detail-row-left">
                        <a href="#/players/${p.id}" class="player-link" onclick="event.stopPropagation()">${p.name}</a>
                        ${!active ? '<span style="color:var(--text-muted);font-size:0.75rem">(not in)</span>' : ''}
                    </div>
                    <div class="detail-row-right">
                        ${active ? `
                            <span class="pay-badge ${pay?.is_paid ? 'pay-paid' : 'pay-pending'}">
                                ${pay?.is_paid ? (pay?.confirmed_by ? 'Confirmed ✅' : 'Paid ✅') : 'Pending ❌'}
                            </span>
                            ${isMe && !pay?.is_paid ? `<button class="btn btn-xs btn-green" onclick="App.markSelfPaid(${game.id})">I've Paid</button>` : ''}
                            ${isMe && pay?.is_paid && !pay?.confirmed_by ? `<button class="btn btn-xs btn-out" onclick="App.markSelfUnpaid(${game.id})">Undo</button>` : ''}
                            ${isPayer && pay?.is_paid && !pay?.confirmed_by ? `<button class="btn btn-xs btn-primary" onclick="App.confirmReceipt(${game.id}, '${p.id}')">Confirm</button>` : ''}
                            ${isMe ? `<button class="btn btn-xs btn-out" onclick="App.leaveGame(${game.id})">Leave</button>` : ''}
                        ` : (isMe ? `<button class="btn btn-xs btn-primary" onclick="App.joinGame(${game.id})">Join</button>` : '')}
                        ${canManage && !isMe && active ? `<button class="btn btn-xs" onclick="App.manualTogglePayment(${game.id}, '${p.id}', ${!pay?.is_paid})">${pay?.is_paid ? 'Unpay' : 'Pay'}</button>` : ''}
                    </div>
                </div>`;
            }).join('')}
        </div>

        <!-- Guest players -->
        <div class="detail-section">
            <h4>Guests</h4>
            ${guestPlayers.map(r => `
                <div class="detail-row">
                    <span>🧑 ${r.guest_name}</span>
                    <div>
                        ${canManage ? `<button class="btn btn-xs btn-out" onclick="App.removeGuest(${game.id}, ${r.id})">Remove</button>` : ''}
                    </div>
                </div>
            `).join('') || '<p style="color:var(--text-muted);font-size:0.82rem">No guests.</p>'}
            ${canManage ? `
                <form id="guestForm" style="display:flex;gap:8px;margin-top:8px">
                    <input type="text" id="guestName" placeholder="Guest name" required style="flex:1;padding:8px;background:var(--bg);border:1px solid var(--border);border-radius:8px;color:var(--text)">
                    <button type="submit" class="btn btn-sm btn-primary">Add</button>
                </form>
            ` : ''}
        </div>

        <!-- Scores -->
        ${canManage ? `
        <div class="detail-section">
            <h4>Scores</h4>
            ${inUserPlayers.map(r => {
                const name = r.profiles?.name || 'Player';
                return `
                <div class="detail-row">
                    <span>${name}</span>
                    <div style="display:flex;align-items:center;gap:6px">
                        <input type="number" value="${r.points || 0}" min="0" style="width:60px;padding:4px 8px;background:var(--bg);border:1px solid var(--border);border-radius:6px;color:var(--text);text-align:center"
                            onchange="App.updateScore(${game.id}, '${r.user_id}', this.value)">
                        <span style="font-size:0.75rem;color:var(--text-muted)">pts</span>
                    </div>
                </div>`;
            }).join('')}
        </div>
        ` : ''}
    `;

    // Guest form handler
    const guestForm = $('#guestForm');
    if (guestForm) {
        guestForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = $('#guestName').value.trim();
            if (!name) return;
            await sb.from('registrations').insert({
                game_id: gameId, is_guest: true, guest_name: name, status: 'in'
            });
            $('#guestName').value = '';
            showToast(`${name} added!`);
            openGameDetail(gameId);
        });
    }

    showModal('detailModal');
}

// ==========================================================================
// Game Actions
// ==========================================================================
async function joinGame(gameId) {
    if (!(await requireAuth())) return;
    const user = await Auth.user();
    if (!user) return;

    // Check if already registered
    const existing = await sb.from('registrations').select('*').eq('game_id', gameId).eq('user_id', user.id).maybeSingle();
    if (existing.data) {
        await sb.from('registrations').update({ status: 'in', updated_at: new Date().toISOString() }).eq('id', existing.data.id);
    } else {
        await sb.from('registrations').insert({ game_id: gameId, user_id: user.id, status: 'in' });
    }

    // Create payment record if not exists
    const { data: game } = await sb.from('games').select('*').eq('id', gameId).single();
    const { data: inRegs } = await sb.from('registrations').select('*', { count: 'exact' }).eq('game_id', gameId).eq('status', 'in');
    const playerCount = (inRegs?.length || 1);
    const costPer = game?.total_court_fee > 0 ? parseFloat((game.total_court_fee / playerCount).toFixed(2)) : 0;

    const payExisting = await sb.from('payments').select('*').eq('game_id', gameId).eq('user_id', user.id).maybeSingle();
    if (!payExisting.data) {
        await sb.from('payments').insert({
            game_id: gameId, user_id: user.id, amount: costPer, is_paid: false
        });
    }

    // Recalculate all payments
    await recalcPayments(gameId);

    showToast('Joined game! 🏀');
    await loadDashboardGames();
    await loadHomeGames();
    openGameDetail(gameId);
}

async function leaveGame(gameId) {
    if (!(await requireAuth())) return;
    const user = await Auth.user();
    if (!user) return;

    // Check if organizer
    const { data: game } = await sb.from('games').select('*').eq('id', gameId).single();
    if (game?.organizer_id === user.id) {
        showToast('You are the organizer! Transfer ownership or cancel the game first.', 'error');
        return;
    }

    // Check if already paid
    const { data: pay } = await sb.from('payments').select('*').eq('game_id', gameId).eq('user_id', user.id).maybeSingle();
    if (pay?.is_paid) {
        showToast('⚠️ You already paid. Contact the payer for a refund.', 'error');
    }

    await sb.from('registrations').update({ status: 'out', updated_at: new Date().toISOString() }).eq('game_id', gameId).eq('user_id', user.id);
    await recalcPayments(gameId);
    showToast('Left game');
    await loadDashboardGames();
    await loadHomeGames();
    openGameDetail(gameId);
}

async function recalcPayments(gameId) {
    const { data: game } = await sb.from('games').select('*').eq('id', gameId).single();
    const { data: regs } = await sb.from('registrations').select('*').eq('game_id', gameId).eq('status', 'in').not('is_guest', 'is', true);
    const playerCount = (regs || []).length;

    if (game && game.total_court_fee > 0 && playerCount > 0) {
        const costPer = parseFloat((game.total_court_fee / playerCount).toFixed(2));
        await sb.from('games').update({ cost_per_player: costPer, updated_at: new Date().toISOString() }).eq('id', gameId);

        // Update all payment amounts
        for (const r of (regs || [])) {
            if (!r.user_id) continue;
            const { data: pay } = await sb.from('payments').select('*').eq('game_id', gameId).eq('user_id', r.user_id).maybeSingle();
            if (pay) {
                await sb.from('payments').update({ amount: costPer }).eq('id', pay.id);
            }
        }
    }
}

async function markSelfPaid(gameId) {
    if (!(await requireAuth())) return;
    const user = await Auth.user();
    await sb.from('payments').update({
        is_paid: true,
        paid_at: new Date().toISOString()
    }).eq('game_id', gameId).eq('user_id', user.id);
    showToast('Marked as paid ✅');
    openGameDetail(gameId);
    await loadDashboardGames();
}

async function markSelfUnpaid(gameId) {
    if (!(await requireAuth())) return;
    const user = await Auth.user();
    await sb.from('payments').update({
        is_paid: false,
        paid_at: null
    }).eq('game_id', gameId).eq('user_id', user.id);
    showToast('Marked as pending');
    openGameDetail(gameId);
    await loadDashboardGames();
}

async function confirmReceipt(gameId, userId) {
    if (!(await requireAuth())) return;
    const me = await Auth.user();
    await sb.from('payments').update({
        confirmed_by: me.id,
        confirmed_at: new Date().toISOString()
    }).eq('game_id', gameId).eq('user_id', userId);
    showToast('Payment confirmed! ✅');
    openGameDetail(gameId);
}

async function manualTogglePayment(gameId, userId, paid) {
    if (!(await requireAuth())) return;
    const me = await Auth.user();
    const payload = paid ? {
        is_paid: true,
        paid_at: new Date().toISOString(),
        confirmed_by: me.id,
        confirmed_at: new Date().toISOString()
    } : {
        is_paid: false,
        paid_at: null,
        confirmed_by: null,
        confirmed_at: null
    };

    const existing = await sb.from('payments').select('*').eq('game_id', gameId).eq('user_id', userId).maybeSingle();
    if (existing.data) {
        await sb.from('payments').update(payload).eq('id', existing.data.id);
    } else {
        const { data: game } = await sb.from('games').select('*').eq('id', gameId).single();
        await sb.from('payments').insert({
            game_id: gameId, user_id: userId,
            amount: game?.cost_per_player || 0,
            ...payload
        });
    }
    showToast(paid ? 'Marked as paid ✅' : 'Marked as pending');
    openGameDetail(gameId);
}

async function updateScore(gameId, userId, points) {
    const pts = parseInt(points) || 0;
    await sb.from('registrations').update({ points: pts }).eq('game_id', gameId).eq('user_id', userId);
}

async function removeGuest(gameId, regId) {
    await sb.from('registrations').delete().eq('id', regId);
    showToast('Guest removed');
    openGameDetail(gameId);
}

// ==========================================================================
// Transfer Ownership
// ==========================================================================
async function transferOwnership(gameId) {
    if (!(await requireAuth())) return;

    const { data: regs } = await sb.from('registrations')
        .select('user_id, profiles(name)')
        .eq('game_id', gameId).eq('status', 'in')
        .not('user_id', 'is', null);

    const players = (regs || []).filter(r => r.user_id);
    if (!players.length) { showToast('No players to transfer to', 'error'); return; }

    // Build a simple selection UI in confirm modal
    const options = players.map(r => `<option value="${r.user_id}">${r.profiles?.name || 'Unknown'}</option>`).join('');
    showConfirmModal('Transfer Ownership', `
        <p>Select the new organizer:</p>
        <select id="transferSelect" style="width:100%;padding:8px;margin-top:8px;background:var(--bg);border:1px solid var(--border);border-radius:8px;color:var(--text)">${options}</select>
    `, async () => {
        const newOrgId = $('#transferSelect').value;
        if (!newOrgId) return;
        await sb.from('games').update({
            organizer_id: newOrgId,
            updated_at: new Date().toISOString()
        }).eq('id', gameId);
        showToast('Ownership transferred! 🔄');
        openGameDetail(gameId);
        await loadDashboardGames();
    });
}

// ==========================================================================
// Cancel Game
// ==========================================================================
async function confirmCancelGame(gameId) {
    if (!(await requireAuth())) return;
    showConfirmModal('Cancel Game', `
        <p style="color:var(--red)">⚠️ This action is <strong>irreversible</strong>.</p>
        <p>Are you sure you want to cancel this game?</p>
    `, async () => {
        const user = await Auth.user();
        await sb.from('games').update({
            status: 'cancelled',
            cancelled_at: new Date().toISOString(),
            cancelled_by: user.id,
            updated_at: new Date().toISOString()
        }).eq('id', gameId);
        showToast('Game cancelled');
        hideModal('detailModal');
        await loadDashboardGames();
        await loadHomeGames();
    });
}

// ==========================================================================
// Confirm Modal (reusable)
// ==========================================================================
$('#closeConfirmModal').addEventListener('click', () => hideModal('confirmModal'));
$('#confirmCancel').addEventListener('click', () => hideModal('confirmModal'));

let confirmCallback = null;
function showConfirmModal(title, messageHtml, cb) {
    $('#confirmTitle').textContent = title;
    $('#confirmMessage').innerHTML = messageHtml;
    confirmCallback = cb;
    showModal('confirmModal');
}
$('#confirmOk').addEventListener('click', async () => {
    if (confirmCallback) await confirmCallback();
    hideModal('confirmModal');
    confirmCallback = null;
});

// ==========================================================================
// Admin
// ==========================================================================
async function renderAdmin() {
    if (!(await requireAuth())) return;
    const isAdmin = await Auth.isAdmin();
    if (!isAdmin) { showToast('Access denied', 'error'); Router.navigate('/'); return; }
    $('#page-admin').hidden = false;
    await loadAdminPlayers();
}

async function loadAdminPlayers(search = '') {
    if (!sb) return;
    let query = sb.from('profiles').select('*').order('name');
    if (search) query = query.ilike('name', `%${search}%`);
    const { data } = await query;

    $('#adminPlayersTable').innerHTML = `
        <table class="stats-table">
            <thead><tr><th>Name</th><th>Phone</th><th>Position</th><th>Role</th><th>Active</th><th>Actions</th></tr></thead>
            <tbody>
                ${(data || []).map(p => `
                    <tr>
                        <td style="font-weight:600">${p.name}</td>
                        <td>${p.phone || '-'}</td>
                        <td>${p.position || 'Any'}</td>
                        <td><span class="badge-${p.role}">${p.role}</span></td>
                        <td>${p.is_active ? '✅' : '❌'}</td>
                        <td>
                            <button class="btn btn-xs" onclick="App.adminEditPlayer('${p.id}')">Edit</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

$('#adminPlayerSearch').addEventListener('input', (e) => loadAdminPlayers(e.target.value));

async function adminEditPlayer(userId) {
    const { data: p } = await sb.from('profiles').select('*').eq('id', userId).single();
    if (!p) return;
    $('#adminPlayerId').value = p.id;
    $('#adminPlayerName').value = p.name || '';
    $('#adminPlayerPhone').value = p.phone || '';
    $('#adminPlayerHeight').value = p.height_cm || '';
    $('#adminPlayerJersey').value = p.jersey_num || '';
    $('#adminPlayerPosition').value = p.position || 'Any';
    $('#adminPlayerRole').value = p.role || 'player';
    $('#adminPlayerActive').checked = p.is_active;
    showModal('adminPlayerModal');
}

$('#closeAdminPlayerModal').addEventListener('click', () => hideModal('adminPlayerModal'));
$('#adminPlayerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#adminPlayerId').value;
    const payload = {
        name: $('#adminPlayerName').value.trim(),
        phone: $('#adminPlayerPhone').value.trim(),
        height_cm: parseInt($('#adminPlayerHeight').value) || null,
        jersey_num: parseInt($('#adminPlayerJersey').value) || null,
        position: $('#adminPlayerPosition').value,
        role: $('#adminPlayerRole').value,
        is_active: $('#adminPlayerActive').checked,
        updated_at: new Date().toISOString()
    };
    const { error } = await sb.from('profiles').update(payload).eq('id', id);
    if (error) { showToast('Error: ' + error.message, 'error'); return; }
    hideModal('adminPlayerModal');
    showToast('Player updated!');
    loadAdminPlayers($('#adminPlayerSearch').value);
});

async function loadAdminGames() {
    if (!sb) return;
    const { data } = await sb
        .from('games')
        .select('*, venues(name), profiles!games_organizer_id_fkey(name)')
        .order('game_date', { ascending: false })
        .limit(50);

    $('#adminGamesTable').innerHTML = `
        <table class="stats-table">
            <thead><tr><th>Date</th><th>Venue</th><th>Organizer</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
                ${(data || []).map(g => `
                    <tr>
                        <td>${fmtDate(g.game_date)}</td>
                        <td>${g.venues?.name || 'TBD'}</td>
                        <td>${g.profiles?.name || 'Unknown'}</td>
                        <td><span class="game-card-badge badge-${g.status}">${g.status}</span></td>
                        <td>
                            <button class="btn btn-xs" onclick="App.openGameDetail(${g.id})">View</button>
                            ${g.status !== 'cancelled' ? `<button class="btn btn-xs btn-out" onclick="App.confirmCancelGame(${g.id})">Cancel</button>` : ''}
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

async function loadAdminVenues() {
    if (!sb) return;
    const { data } = await sb.from('venues').select('*').order('name');
    $('#adminVenuesTable').innerHTML = `
        <table class="stats-table">
            <thead><tr><th>Name</th><th>Address</th><th>Booking URL</th><th>Active</th><th>Actions</th></tr></thead>
            <tbody>
                ${(data || []).map(v => `
                    <tr>
                        <td style="font-weight:600">${v.name}</td>
                        <td>${v.address || '-'}</td>
                        <td><a href="${v.booking_url || '#'}" target="_blank" style="color:var(--blue)">Link ↗</a></td>
                        <td>${v.is_active ? '✅' : '❌'}</td>
                        <td>
                            <button class="btn btn-xs" onclick="App.adminEditVenue(${v.id})">Edit</button>
                        </td>
                    </tr>
                `).join('')}
            </tbody>
        </table>
    `;
}

$('#addVenueBtn').addEventListener('click', () => {
    $('#venueId').value = '';
    $('#venueModalTitle').textContent = 'Add Venue';
    $('#venueForm').reset();
    showModal('venueModal');
});

async function adminEditVenue(venueId) {
    const { data: v } = await sb.from('venues').select('*').eq('id', venueId).single();
    if (!v) return;
    $('#venueId').value = v.id;
    $('#venueName').value = v.name;
    $('#venueAddress').value = v.address || '';
    $('#venueUrl').value = v.booking_url || '';
    $('#venueActive').checked = v.is_active;
    $('#venueModalTitle').textContent = 'Edit Venue';
    showModal('venueModal');
}

$('#closeVenueModal').addEventListener('click', () => hideModal('venueModal'));
$('#venueForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = $('#venueId').value;
    const payload = {
        name: $('#venueName').value.trim(),
        address: $('#venueAddress').value.trim(),
        booking_url: $('#venueUrl').value.trim(),
        is_active: $('#venueActive').checked
    };
    let result;
    if (id) {
        result = await sb.from('venues').update(payload).eq('id', id);
    } else {
        result = await sb.from('venues').insert(payload);
    }
    if (result.error) { showToast('Error: ' + result.error.message, 'error'); return; }
    hideModal('venueModal');
    showToast(id ? 'Venue updated!' : 'Venue added!');
    loadAdminVenues();
    loadVenueOptions();
});

// ==========================================================================
// App API (exposed to window for onclick handlers)
// ==========================================================================
const App = {
    openGameDetail, openCreateGameModal, openEditGameModal,
    joinGame, leaveGame,
    markSelfPaid, markSelfUnpaid, confirmReceipt, manualTogglePayment,
    updateScore, removeGuest,
    transferOwnership, confirmCancelGame,
    adminEditPlayer, adminEditVenue,
    openEditProfile: () => {
        const form = $('#profileEditForm');
        if (form) form.hidden = false;
    }
};
window.App = App;
window.Router = Router;

// ==========================================================================
// Init
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    if (!initSupabase()) return;

    // Listen to hash changes
    window.addEventListener('hashchange', () => Router.handle());

    // Listen to auth state changes
    Auth.onStateChange((event, session) => {
        if (event === 'SIGNED_IN') {
            console.log('✅ User signed in:', session?.user?.email);
        }
        if (event === 'SIGNED_OUT') {
            console.log('👋 User signed out');
            // If on a protected page, redirect to home
            const protectedPages = ['dashboard', 'profile', 'admin'];
            if (protectedPages.includes(Router.current)) {
                Router.navigate('/');
            }
        }
        updateHeader();
    });

    // Initial route
    Router.handle();
});
