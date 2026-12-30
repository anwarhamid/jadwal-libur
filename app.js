// Firebase is initialized in `firebase-config.js` and `auth`/`db`/`firestore` are exposed on `window`.
// We keep safe fallbacks in case the config file wasn't loaded.
const auth = window.auth || (typeof firebase !== 'undefined' && typeof firebase.auth === 'function' ? firebase.auth() : null);
const db = window.db || (typeof firebase !== 'undefined' && typeof firebase.database === 'function' ? firebase.database() : null);
const firestore = window.firestore || (typeof firebase !== 'undefined' && typeof firebase.firestore === 'function' ? firebase.firestore() : null);
let currentAuthUser = null;
let loggedInProfile = null; // { uid, name, key } resolved from Firestore `users`
let profileLoading = false;
let profileError = '';
let actionMode = 'assign'; // 'assign' | 'delete'
let appInitialized = false;

const months = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

// Data libur nasional 2026 & 2027
const nationalHolidays = {
    // --- 2026 ---
    "2026-01-01": "New Year's Day",
    "2026-01-16": "Ascension of the Prophet Muhammad",
    "2026-02-17": "Chinese New Year's Day",
    "2026-03-19": "Nyepi (Hindu New Year)",
    "2026-03-20": "Idul Fitri Day 1",
    "2026-03-21": "Idul Fitri Day 2",
    "2026-04-03": "Good Friday",
    "2026-04-05": "Easter Sunday",
    "2026-05-01": "International Labor Day",
    "2026-05-14": "Ascension Day of Jesus Christ",
    "2026-05-27": "Idul Adha",
    "2026-05-31": "Waisak Day",
    "2026-06-01": "Pancasila Day",
    "2026-06-16": "Islamic New Year",
    "2026-08-17": "Indonesian Independence Day",
    "2026-08-25": "Maulid Nabi Muhammad",
    "2026-12-25": "Christmas Day",

    // --- 2027 ---
    "2027-01-01": "New Year's Day",
    "2027-01-05": "Isra Mikraj",
    "2027-02-06": "Chinese New Year's Day",
    "2027-03-08": "Nyepi (Hindu New Year)",
    "2027-03-10": "Idul Fitri Day 1",
    "2027-03-11": "Idul Fitri Day 2",
    "2027-03-26": "Good Friday",
    "2027-03-28": "Easter Sunday",
    "2027-05-01": "International Labor Day",
    "2027-05-06": "Ascension Day of Jesus Christ",
    "2027-05-17": "Idul Adha",
    "2027-05-20": "Waisak Day",
    "2027-06-01": "Pancasila Day",
    "2027-06-06": "Islamic New Year",
    "2027-08-14": "Maulid Nabi Muhammad",
    "2027-08-17": "Indonesian Independence Day",
    "2027-12-25": "Christmas Day"
};

// Default users; can be extended at runtime via settings
let users = ["rizky", "farhan", "krisna", "yusa", "siliya", "taufiq"];
// Map name -> color (hex). Pre-seeded to match existing CSS variables/colors
let userColors = {
    rizky: getComputedStyle(document.documentElement).getPropertyValue('--rizky').trim() || '#99727c',
    farhan: getComputedStyle(document.documentElement).getPropertyValue('--farhan').trim() || '#ffc0cb',
    krisna: getComputedStyle(document.documentElement).getPropertyValue('--krisna').trim() || '#eab308',
    yusa: getComputedStyle(document.documentElement).getPropertyValue('--yusa').trim() || '#f19d60',
    siliya: getComputedStyle(document.documentElement).getPropertyValue('--siliya').trim() || '#70cada',
    taufiq: getComputedStyle(document.documentElement).getPropertyValue('--taufiq').trim() || '#82f160',
};
let selectedUser = "";
let allData = {};
// Map that holds display labels for users (e.g., 'anwar' -> 'ANWAR')
let userDataLabelMap = {};

let currentYear = 2026;
const MAX_PER_MONTH = 5;
const VALID_USERS = new Set([...users, 'none']);
let firebaseConnected = false;
// Keep logs only for this many days (remote + local)
const LOG_RETENTION_DAYS = 15;

// --- Theme Toggle Helper (Light / Dark Liquid Glass) ---
function syncThemeIcons() {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const moon = document.getElementById('theme-icon-moon');
    const sun = document.getElementById('theme-icon-sun');
    if (moon) moon.style.display = isDark ? 'none' : 'block';
    if (sun) sun.style.display = isDark ? 'block' : 'none';
}

function initThemeToggle() {
    syncThemeIcons();
    const btn = document.getElementById('theme-toggle-btn');
    if (!btn || btn.dataset.boundTheme) return;
    btn.dataset.boundTheme = '1';
    btn.addEventListener('click', () => {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const next = isDark ? 'light' : 'dark';
        if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
        else document.documentElement.removeAttribute('data-theme');
        try { localStorage.setItem('jadwal_theme', next); } catch (e) { }
        syncThemeIcons();
    });
}

// --- Accessible Liquid Glass Confirm Modal ---
function showConfirm(message, options = {}) {
    const overlay = document.getElementById('confirm-overlay');
    const titleEl = document.getElementById('confirm-title');
    const msgEl = document.getElementById('confirm-message');
    const okBtn = document.getElementById('confirm-ok-btn');
    const cancelBtn = document.getElementById('confirm-cancel-btn');

    if (!overlay || !msgEl || !okBtn || !cancelBtn) {
        return Promise.resolve(window.confirm(message));
    }

    return new Promise((resolve) => {
        const prevActive = document.activeElement;
        if (titleEl) titleEl.textContent = options.title || 'Konfirmasi';
        msgEl.textContent = message;
        okBtn.textContent = options.confirmText || 'Ya, Lanjutkan';
        cancelBtn.textContent = options.cancelText || 'Batal';
        okBtn.className = options.danger ? 'btn-danger' : 'btn-primary';

        overlay.classList.add('is-open');
        overlay.setAttribute('aria-hidden', 'false');
        setTimeout(() => { try { okBtn.focus(); } catch (e) { } }, 20);

        function cleanup(result) {
            overlay.classList.remove('is-open');
            overlay.setAttribute('aria-hidden', 'true');
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            overlay.removeEventListener('click', onBackdrop);
            document.removeEventListener('keydown', onKey);
            if (prevActive && typeof prevActive.focus === 'function') {
                try { prevActive.focus(); } catch (e) { }
            }
            resolve(result);
        }

        function onOk() { cleanup(true); }
        function onCancel() { cleanup(false); }
        function onBackdrop(e) { if (e.target === overlay) cleanup(false); }
        function onKey(e) { if (e.key === 'Escape') cleanup(false); }

        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        overlay.addEventListener('click', onBackdrop);
        document.addEventListener('keydown', onKey);
    });
}

// --- Firestore Profile Resolution (users collection by uid) ---
const FALLBACK_USER_PALETTE = ['#3b82f6', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#06b6d4', '#f97316', '#6366f1'];

function pickFallbackColor(key) {
    let hash = 0;
    for (let i = 0; i < key.length; i++) {
        hash = ((hash << 5) - hash) + key.charCodeAt(i);
        hash |= 0;
    }
    return FALLBACK_USER_PALETTE[Math.abs(hash) % FALLBACK_USER_PALETTE.length];
}

function resolveUserKeyFromName(rawName) {
    const clean = String(rawName || '').trim();
    const slug = clean.toLowerCase().replace(/\s+/g, '-');
    if (!slug) return '';
    // Prefer an existing user key matching either the slug or display label
    const matched = users.find(u => {
        if (u.toLowerCase() === slug) return true;
        const lbl = (userDataLabelMap[u] || u).trim().toLowerCase();
        return lbl === clean.toLowerCase();
    });
    return matched || slug;
}

function ensureLoggedInUserRegistered() {
    if (!loggedInProfile || !loggedInProfile.name) return;
    const key = resolveUserKeyFromName(loggedInProfile.name);
    if (!key) return;
    loggedInProfile.key = key;

    const rootStyle = getComputedStyle(document.documentElement);
    const cssVar = rootStyle.getPropertyValue(`--${key}`).trim();
    if (!users.includes(key)) {
        users.push(key);
        if (!userColors[key]) userColors[key] = cssVar || pickFallbackColor(key);
        if (!userDataLabelMap[key]) userDataLabelMap[key] = loggedInProfile.name.toUpperCase();
        saveUsersToStorage();
    } else {
        if (!userColors[key]) userColors[key] = cssVar || pickFallbackColor(key);
        if (!userDataLabelMap[key]) userDataLabelMap[key] = loggedInProfile.name.toUpperCase();
    }

    selectedUser = actionMode === 'delete' ? 'none' : loggedInProfile.key;
}

function setActionMode(mode) {
    actionMode = mode === 'delete' ? 'delete' : 'assign';
    if (actionMode === 'delete') {
        selectedUser = 'none';
    } else {
        selectedUser = loggedInProfile ? loggedInProfile.key : '';
    }
    const assignBtn = document.getElementById('mode-assign-btn');
    const deleteBtn = document.getElementById('mode-delete-btn');
    if (assignBtn) {
        const isAssign = actionMode === 'assign';
        assignBtn.classList.toggle('active', isAssign);
        assignBtn.setAttribute('aria-pressed', isAssign ? 'true' : 'false');
    }
    if (deleteBtn) {
        const isDelete = actionMode === 'delete';
        deleteBtn.classList.toggle('active', isDelete);
        deleteBtn.setAttribute('aria-pressed', isDelete ? 'true' : 'false');
    }
    updateActiveToolIndicator();
}

async function loadLoggedInUserProfile(authUser) {
    if (!authUser) return;
    profileLoading = true;
    profileError = '';
    loggedInProfile = null;
    updateActiveToolIndicator();

    if (!firestore) {
        profileLoading = false;
        profileError = 'Layanan Firestore tidak tersedia. Muat ulang halaman.';
        updateActiveToolIndicator();
        showToast(profileError, 'error');
        return;
    }

    try {
        let userDataDoc = null;
        // 1. Query by field `uid == authUser.uid`
        const querySnap = await firestore.collection('users')
            .where('uid', '==', authUser.uid)
            .limit(1)
            .get();
        if (!querySnap.empty) {
            userDataDoc = querySnap.docs[0].data();
        } else {
            // 2. Fallback: document ID equals `authUser.uid`
            const docSnap = await firestore.collection('users').doc(authUser.uid).get();
            if (docSnap.exists) {
                userDataDoc = docSnap.data();
            }
        }

        const rawName = userDataDoc && typeof userDataDoc.name === 'string' ? userDataDoc.name.trim() : '';
        if (!rawName) {
            profileLoading = false;
            profileError = 'Profil karyawan tidak ditemukan di Firestore untuk akun ini. Hubungi Admin.';
            selectedUser = actionMode === 'delete' ? 'none' : '';
            updateActiveToolIndicator();
            showToast(profileError, 'warning', 6000);
            return;
        }

        loggedInProfile = {
            uid: authUser.uid,
            name: rawName,
            key: ''
        };
        profileLoading = false;
        profileError = '';
        ensureLoggedInUserRegistered();

        const userEmailEl = document.getElementById('nav-user-email');
        if (userEmailEl) {
            userEmailEl.textContent = `${loggedInProfile.name} (${authUser.email || ''})`;
            userEmailEl.title = `${loggedInProfile.name} — ${authUser.email || 'Akun aktif'}`;
        }

        setActionMode(actionMode);
        renderUserOptions();
        renderUserList();
        renderCalendar();
        updateDashboard();
    } catch (err) {
        console.error('loadLoggedInUserProfile failed', err);
        profileLoading = false;
        profileError = 'Gagal memuat profil karyawan dari Firestore.';
        updateActiveToolIndicator();
        showToast(profileError + (err && err.message ? ' (' + err.message + ')' : ''), 'error', 6000);
    }
}

function isOwnedByLoggedInUser(ownerKey) {
    if (!ownerKey || !loggedInProfile) return false;
    const ownerNorm = String(ownerKey).trim().toLowerCase();
    const activeKeyNorm = String(loggedInProfile.key || '').trim().toLowerCase();
    if (activeKeyNorm && ownerNorm === activeKeyNorm) return true;
    const ownerLabel = String(userDataLabelMap[ownerKey] || ownerKey).trim().toLowerCase();
    const profileName = String(loggedInProfile.name || '').trim().toLowerCase();
    return Boolean(profileName && ownerLabel === profileName);
}

// --- Active Tool Indicator ---
function updateActiveToolIndicator() {
    const dot = document.getElementById('active-tool-dot');
    const text = document.getElementById('active-tool-text');
    const assignDot = document.getElementById('mode-assign-dot');
    const assignLabel = document.getElementById('mode-assign-label');

    if (profileLoading) {
        if (dot) dot.style.background = 'var(--warning)';
        if (text) text.textContent = 'Memuat profil karyawan...';
        if (assignLabel) assignLabel.textContent = 'Isi Jadwal';
        return;
    }

    if (!loggedInProfile) {
        if (dot) dot.style.background = 'var(--danger)';
        if (text) text.textContent = 'Profil tidak ditemukan';
        if (assignDot) assignDot.style.background = 'var(--text-muted)';
        if (assignLabel) assignLabel.textContent = 'Isi Jadwal';
        return;
    }

    const label = userDataLabelMap[loggedInProfile.key] || loggedInProfile.name.toUpperCase();
    const color = userColors[loggedInProfile.key]
        || getComputedStyle(document.documentElement).getPropertyValue(`--${loggedInProfile.key}`).trim()
        || 'var(--accent-primary)';

    if (assignDot) assignDot.style.background = color;
    if (assignLabel) assignLabel.textContent = `Isi Jadwal (${label})`;

    if (actionMode === 'delete' || selectedUser === 'none') {
        if (dot) dot.style.background = 'var(--danger)';
        if (text) text.textContent = `Mode Hapus · ${label}`;
        return;
    }

    if (dot) dot.style.background = color;
    if (text) text.textContent = `Masuk sebagai: ${label}`;
}

// Fungsi untuk mengganti tahun dari dropdown navbar
function changeYear(yearVal) {
    currentYear = parseInt(yearVal, 10) || 2026;
    renderCalendar();
    updateDashboard();
}

// --- Logging helpers (defined early so calls from init won't ReferenceError) ---
let localLogs = [];

function loadLogs() {
    try {
        const raw = localStorage.getItem('jadwal_logs');
        if (raw) localLogs = JSON.parse(raw) || [];
    } catch (e) { localLogs = []; }
    // Prune local logs older than retention window
    try { pruneLocalLogs(); } catch (e) { /* ignore */ }
}

// Remove local logs older than retention window and persist
function pruneLocalLogs() {
    const now = Date.now();
    const cutoff = now - (LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const before = localLogs.length;
    localLogs = (localLogs || []).filter(l => (l && l.ts && l.ts >= cutoff) || !l.ts);
    if (localLogs.length !== before) {
        try { localStorage.setItem('jadwal_logs', JSON.stringify(localLogs)); } catch (e) { }
    }
}

// Prune remote Firebase logs older than retention window (destructive)
function pruneOldLogsRemote() {
    if (!db) return Promise.resolve();
    const cutoff = Date.now() - (LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    return db.ref('audit/logs').once('value').then(snap => {
        const val = snap.val();
        if (!val) return;
        const removes = [];
        Object.keys(val).forEach(k => {
            const entry = val[k];
            if (!entry) return;
            if (entry.ts && entry.ts < cutoff) {
                removes.push(k);
            }
        });
        // perform removals sequentially to avoid overloading
        return removes.reduce((p, key) => p.then(() => db.ref('audit/logs/' + key).remove().catch(e => { console.warn('prune remove failed', e); })), Promise.resolve());
    }).catch(e => { console.warn('pruneOldLogsRemote failed', e); });
}

// Toast helper (non-blocking notifications)
function showToast(message, type = 'info', duration = 4000) {
    try {
        const container = document.getElementById('toast-container');
        if (!container) return;
        const t = document.createElement('div'); t.className = `toast ${type}`;
        const msg = document.createElement('div'); msg.className = 'tmsg'; msg.innerText = message;
        const close = document.createElement('button'); close.className = 'tclose'; close.innerText = '×';
        close.onclick = () => { try { t.remove(); } catch (e) { } };
        t.appendChild(msg); t.appendChild(close);
        container.appendChild(t);
        setTimeout(() => { try { t.remove(); } catch (e) { } }, duration);
    } catch (e) { console.warn('showToast failed', e); }
}

// Retry helper for pending logs
function retryPendingLog(logEntry) {
    if (!logEntry) return;
    showToast('Mencoba mengirim ulang log...', 'info');
    // Attempt to push to Firebase
    writeFirebasePush('audit/logs', logEntry).then(() => {
        // find and clear pending flag in localLogs
        try {
            const idx = localLogs.findIndex(l => l.ts === logEntry.ts && l.action === logEntry.action && (l.subject || '') === (logEntry.subject || ''));
            if (idx !== -1) {
                delete localLogs[idx].pending;
                localStorage.setItem('jadwal_logs', JSON.stringify(localLogs));
            }
        } catch (e) { console.warn('retryPendingLog update failed', e); }
        // attempt pruning remote logs after successful retry
        try { pruneOldLogsRemote(); } catch (e) { console.warn('prune after retry failed', e); }
        showToast('Log berhasil dikirim ke server', 'success');
        try { pruneLocalLogs(); renderLogs(); } catch (e) { }
    }).catch(err => {
        console.warn('retryPendingLog failed', err);
        showToast('Gagal mengirim log. Coba lagi nanti.', 'error');
    });
}

function renderLogs(limit = 50) {
    const container = document.getElementById('logs-container');
    if (!container) return;
    container.innerHTML = '';
    // apply filters
    const userFilterEl = document.getElementById('log-filter-user');
    const typeFilterEl = document.getElementById('log-filter-type');
    const timeFilterEl = document.getElementById('log-filter-time');
    const startEl = document.getElementById('log-filter-start');
    const endEl = document.getElementById('log-filter-end');
    const userFilter = userFilterEl ? userFilterEl.value : '';
    const typeFilter = typeFilterEl ? typeFilterEl.value : '';
    const timeFilter = timeFilterEl ? timeFilterEl.value : '';
    const listRaw = (localLogs || []);
    let filtered = listRaw;
    if (userFilter) filtered = filtered.filter(l => (l.subject || '').toLowerCase() === userFilter.toLowerCase());
    if (typeFilter) filtered = filtered.filter(l => l.action === typeFilter);

    // Time filtering
    if (timeFilter) {
        let startTs = null, endTs = null;
        const now = Date.now();
        if (timeFilter === 'today') {
            const d = new Date(); d.setHours(0, 0, 0, 0); startTs = d.getTime(); endTs = now;
        } else if (timeFilter === 'last7') {
            startTs = now - (7 * 24 * 60 * 60 * 1000);
            endTs = now;
        } else if (timeFilter === 'last30') {
            startTs = now - (30 * 24 * 60 * 60 * 1000);
            endTs = now;
        } else if (timeFilter === 'custom') {
            try {
                if (startEl && startEl.value) {
                    const s = new Date(startEl.value); s.setHours(0, 0, 0, 0); startTs = s.getTime();
                }
                if (endEl && endEl.value) {
                    const e = new Date(endEl.value); e.setHours(23, 59, 59, 999); endTs = e.getTime();
                }
            } catch (e) { /* ignore parse errors */ }
        }
        if (startTs || endTs) {
            filtered = filtered.filter(l => {
                if (!l.ts) return false;
                if (startTs && l.ts < startTs) return false;
                if (endTs && l.ts > endTs) return false;
                return true;
            });
        }
    }

    const list = filtered.slice(0, limit);
    if (!list.length) {
        const empty = document.createElement('div');
        empty.className = 'logs-empty';
        empty.textContent = 'Belum ada riwayat perubahan yang sesuai filter.';
        container.appendChild(empty);
        return;
    }
    list.forEach(l => {
        const item = document.createElement('div'); item.className = 'log-item';
        const left = document.createElement('div'); left.className = 'left';
        const msg = document.createElement('div'); msg.className = 'msg';
        let human = '';
        if (l.action === 'set') human = `${(l.subject || '').toUpperCase()} ditambahkan pada ${l.date}`;
        else if (l.action === 'remove') human = `Penghapusan libur pada ${l.date}`;
        else if (l.action === 'user:add') human = `Tambah user ${(l.subject || '').toUpperCase()}`;
        else if (l.action === 'user:edit') human = `Edit user ${(l.subject || '').toUpperCase()}`;
        else if (l.action === 'user:delete') human = `Hapus user ${(l.subject || '').toUpperCase()}`;
        else human = `${l.action} ${l.subject || ''} ${l.date || ''}`;
        msg.innerText = human;
        const t = document.createElement('div'); t.className = 'time'; t.innerText = new Date(l.ts).toLocaleString('id-ID');
        left.appendChild(msg); left.appendChild(t);
        const right = document.createElement('div'); right.className = 'right';
        const badge = document.createElement('div');
        const actionCls = l.pending
            ? 'is-pending'
            : (l.action === 'remove' ? 'is-remove' : (l.action === 'user:delete' ? 'is-delete' : (l.action === 'set' ? 'is-set' : (l.action === 'user:add' ? 'is-add' : ''))));
        badge.className = `action ${actionCls}`.trim();
        badge.innerText = l.pending ? 'PENDING' : (l.action || 'LOG');
        right.appendChild(badge);
        // If entry is pending, add a Retry button
        if (l.pending) {
            const retry = document.createElement('button'); retry.type = 'button'; retry.className = 'btn-retry'; retry.innerText = 'Coba Ulang';
            retry.onclick = (ev) => { ev.stopPropagation(); try { retryPendingLog(l); } catch (e) { console.warn(e); } };
            right.appendChild(retry);
        }
        item.appendChild(left); item.appendChild(right);
        container.appendChild(item);
    });
}

function writeFirebasePush(path, value) {
    if (!db) return Promise.reject(new Error('no-db'));
    return db.ref(path).push(value).catch(err => { console.warn('Firebase push error', err); return Promise.reject(err); });
}

function addLogEntry(dateId, action, subject, meta) {
    const entry = {
        ts: Date.now(),
        date: dateId || null,
        action: action,
        subject: subject || null,
        actor: currentAuthUser ? currentAuthUser.email : null,
        meta: meta || {},
        source: 'client'
    };
    try {
        localLogs.unshift(entry);
        if (localLogs.length > 500) localLogs = localLogs.slice(0, 500);
        localStorage.setItem('jadwal_logs', JSON.stringify(localLogs));
    } catch (e) { console.warn('addLogEntry local save failed', e); }
    if (db) {
        writeFirebasePush('audit/logs', entry).then(() => {
            // After pushing, attempt remote pruning to enforce retention
            try { pruneOldLogsRemote(); } catch (e) { console.warn('prune after push failed', e); }
        }).catch(() => { try { localLogs[0].pending = true; localStorage.setItem('jadwal_logs', JSON.stringify(localLogs)); } catch (e) { } });
    }
    try { renderLogs(); } catch (e) { }
}


// Monitor Realtime Database connection status ('.info/connected')
function monitorFirebaseConnection() {
    if (!db) return;
    try {
        const connRef = db.ref('.info/connected');
        connRef.on('value', snap => {
            firebaseConnected = !!snap.val();
            console.log('Firebase connection state:', firebaseConnected);
            // update small UI indicator if present
            try {
                const el = document.getElementById('firebase-status');
                const labelEl = document.getElementById('firebase-status-label');
                if (el) {
                    el.classList.toggle('online', firebaseConnected);
                    el.classList.toggle('offline', !firebaseConnected);
                    el.title = firebaseConnected ? 'Firebase: connected' : 'Firebase: disconnected';
                }
                if (labelEl) {
                    labelEl.textContent = firebaseConnected ? 'Online' : 'Offline';
                }
            } catch (e) { /* ignore DOM timing issues */ }
        });
    } catch (e) {
        console.warn('monitorFirebaseConnection error', e);
    }
}

// Helper wrappers for firebase writes that provide user-facing alerts on failure
function writeFirebaseSet(path, value) {
    if (!db) {
        showToast('Tidak terhubung ke Firebase. Perubahan hanya akan tersimpan secara lokal.', 'warning');
        return Promise.reject(new Error('no-db'));
    }
    return db.ref(path).set(value).catch(err => {
        console.warn('Firebase set error', err);
        showToast('Gagal menyimpan ke Firebase: ' + (err && err.message ? err.message : err), 'error');
        return Promise.reject(err);
    });
}

function writeFirebaseRemove(path) {
    if (!db) {
        showToast('Tidak terhubung ke Firebase. Perubahan hanya akan tersimpan secara lokal.', 'warning');
        return Promise.reject(new Error('no-db'));
    }
    return db.ref(path).remove().catch(err => {
        console.warn('Firebase remove error', err);
        showToast('Gagal menghapus di Firebase: ' + (err && err.message ? err.message : err), 'error');
        return Promise.reject(err);
    });
}

function renderCalendar() {
    const container = document.getElementById('calendar-container');
    console.log('renderCalendar() called for year:', currentYear, 'db available:', !!db);
    container.innerHTML = '';

    const today = new Date();
    const todayId = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const rootStyle = getComputedStyle(document.documentElement);

    for (let m = 0; m < 12; m++) {
        const box = document.createElement('div');
        box.className = 'month-box';
        box.innerHTML = `<div class="month-title"><span>${months[m]}</span><span class="month-title-year">${currentYear}</span></div>`;
        const daysDiv = document.createElement('div');
        daysDiv.className = 'days';
        ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"].forEach((d, idx) => {
            daysDiv.innerHTML += `<div class="day-lbl${idx === 0 ? ' is-sunday' : ''}">${d}</div>`;
        });
        const firstDay = new Date(currentYear, m, 1).getDay();
        const totalDays = new Date(currentYear, m + 1, 0).getDate();
        for (let i = 0; i < firstDay; i++) daysDiv.innerHTML += `<div class="day empty" aria-hidden="true"></div>`;
        for (let d = 1; d <= totalDays; d++) {
            const dateId = `${currentYear}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
            const dayOfWeek = new Date(currentYear, m, d).getDay();
            const dayEl = document.createElement('div');
            dayEl.className = 'day';
            dayEl.setAttribute('role', 'button');
            dayEl.setAttribute('tabindex', '0');

            if (dayOfWeek === 0 || dayOfWeek === 6) dayEl.classList.add('is-weekend');
            if (dateId === todayId) dayEl.classList.add('is-today');

            const userData = allData[dateId];
            const holidayName = nationalHolidays[dateId];
            const displayUser = userData
                ? ((userDataLabelMap && userDataLabelMap[userData]) ? userDataLabelMap[userData] : userData.toUpperCase())
                : '';

            // A. Atur Background dan kontras teks otomatis jika dipilih karyawan
            if (userData) {
                dayEl.classList.add('has-user');
                const bgHex = userColors[userData] || rootStyle.getPropertyValue(`--${userData}`).trim() || '#3b82f6';
                dayEl.style.background = bgHex;
                try {
                    const rec = recommendedTextColor(bgHex);
                    dayEl.style.color = rec === '#000000' ? '#0f172a' : '#ffffff';
                } catch (e) {
                    dayEl.style.color = '#ffffff';
                }
            }

            // B. Tandai Libur Nasional secara semantik
            if (holidayName) {
                dayEl.classList.add('is-holiday');
                dayEl.title = holidayName;
            }

            dayEl.setAttribute('aria-label', `${d} ${months[m]} ${currentYear}${holidayName ? ', ' + holidayName : ''}${displayUser ? ', libur ' + displayUser : ''}`);

            // C. Tampilkan tanggal, libur nasional, dan nama karyawan
            dayEl.innerHTML = `
                <span class="date-num">${d}</span>
                <div class="label-container">
                    ${holidayName ? `<span class="holiday-label">${holidayName}</span>` : ''}
                    ${userData ? `<span class="user-label">${displayUser}</span>` : ''}
                </div>
            `;

            const handleSelectDay = async () => {
                // 0. VALIDASI PROFIL FIRESTORE USER YANG LOGIN
                if (profileLoading) {
                    showToast('Sedang memuat profil karyawan Anda...', 'info');
                    return;
                }
                if (!loggedInProfile || !loggedInProfile.key) {
                    showToast(profileError || 'Profil karyawan belum terdaftar di Firestore. Hubungi Admin.', 'error');
                    return;
                }

                const activeKey = loggedInProfile.key;
                const activeLabel = userDataLabelMap[activeKey] || loggedInProfile.name.toUpperCase();

                // 1. MODE HAPUS JADWAL (hanya boleh menghapus jadwal milik sendiri)
                if (actionMode === 'delete' || selectedUser === 'none') {
                    if (allData[dateId]) {
                        const existingKey = allData[dateId];
                        const existingLabel = userDataLabelMap[existingKey] || existingKey.toUpperCase();
                        if (!isOwnedByLoggedInUser(existingKey)) {
                            showToast(`Anda hanya dapat menghapus jadwal milik sendiri (${activeLabel}). Tanggal ini milik ${existingLabel}.`, 'warning');
                            return;
                        }
                        const yakinHapus = await showConfirm(
                            `Apakah Anda yakin membatalkan jadwal libur Anda (${activeLabel}) pada tanggal ${d} ${months[m]} ${currentYear}?`,
                            { title: 'Batalkan Jadwal Libur', confirmText: 'Ya, Hapus', danger: true }
                        );
                        if (yakinHapus) {
                            writeFirebaseRemove('holidays/' + dateId)
                                .then(() => { addLogEntry(dateId, 'remove', existingKey); })
                                .catch(() => {
                                    if (allData[dateId]) delete allData[dateId];
                                    renderCalendar();
                                    updateDashboard();
                                    addLogEntry(dateId, 'remove', existingKey, { pending: true });
                                });
                        }
                    } else {
                        showToast('Tidak ada jadwal libur pada tanggal ini.', 'info');
                    }
                    return;
                }

                // 2. KLIK ULANG TANGGAL MILIK SENDIRI -> LANGSUNG KONFIRMASI BATALKAN
                if (isOwnedByLoggedInUser(allData[dateId])) {
                    const yakinBatal = await showConfirm(
                        `Batalkan jadwal libur Anda (${activeLabel}) pada tanggal ${d} ${months[m]} ${currentYear}?`,
                        { title: 'Batalkan Jadwal Libur', confirmText: 'Ya, Batalkan', danger: true }
                    );
                    if (yakinBatal) {
                        writeFirebaseRemove('holidays/' + dateId)
                            .then(() => { addLogEntry(dateId, 'remove', activeKey); })
                            .catch(() => {
                                if (allData[dateId]) delete allData[dateId];
                                renderCalendar();
                                updateDashboard();
                                addLogEntry(dateId, 'remove', activeKey, { pending: true });
                            });
                    }
                    return;
                }

                // 3. CEK APAKAH TANGGAL SUDAH DIISI ORANG LAIN
                if (allData[dateId] && allData[dateId] !== activeKey) {
                    const ownerLabel = userDataLabelMap[allData[dateId]] || allData[dateId].toUpperCase();
                    showToast(`Tanggal ini sudah diambil oleh ${ownerLabel}.`, 'warning');
                    return;
                }

                // 4. HITUNG KUOTA BULANAN USER YANG LOGIN
                let count = 0;
                const currentMonthPrefix = `${currentYear}-${String(m + 1).padStart(2, '0')}`;

                Object.keys(allData).forEach(date => {
                    if (date.startsWith(currentMonthPrefix) && allData[date] === activeKey) {
                        count++;
                    }
                });

                // 5. VALIDASI MAKSIMAL 5 HARI
                if (count >= MAX_PER_MONTH) {
                    showToast(`${activeLabel} sudah mencapai maksimal libur (${MAX_PER_MONTH} hari) di bulan ${months[m]} ${currentYear}!`, 'warning');
                    return;
                }

                // 6. KONFIRMASI SIMPAN OTOMATIS ATAS NAMA USER LOGIN
                const yakinLibur = await showConfirm(
                    `Tetapkan jadwal libur untuk ${activeLabel} pada tanggal ${d} ${months[m]} ${currentYear}?`,
                    { title: 'Konfirmasi Jadwal Libur', confirmText: 'Ya, Simpan' }
                );
                if (yakinLibur) {
                    writeFirebaseSet('holidays/' + dateId, activeKey)
                        .then(() => {
                            addLogEntry(dateId, 'set', activeKey);
                        })
                        .catch(() => {
                            allData[dateId] = activeKey;
                            renderCalendar();
                            updateDashboard();
                            addLogEntry(dateId, 'set', activeKey, { pending: true });
                        });
                }
            };

            dayEl.onclick = handleSelectDay;
            dayEl.onkeydown = (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectDay();
                }
            };

            daysDiv.appendChild(dayEl);
        }
        box.appendChild(daysDiv);
        container.appendChild(box);
    }

    // If nothing was appended (unexpected), show fallback message for debugging
    if (!container.hasChildNodes()) {
        const msg = document.createElement('div');
        msg.className = 'glass-card logs-empty';
        msg.innerText = 'Kalender tidak tersedia — buka Console (F12) untuk melihat error.';
        container.appendChild(msg);
        console.warn('renderCalendar: no month boxes rendered');
    }
}

// Ensure initial view visibility matches `.view.active` classes
function ensureInitialView() {
    const views = document.querySelectorAll('.view');
    let anyActive = false;
    views.forEach(v => {
        if (v.classList.contains('active')) {
            v.style.display = 'block';
            anyActive = true;
        } else {
            v.style.display = 'none';
        }
    });
    if (!anyActive) {
        const cv = document.getElementById('control-view');
        if (cv) {
            cv.classList.add('active');
            cv.style.display = 'block';
        }
    }

    // Sync nav-item & desktop nav-pill active state with views
    const isControl = document.getElementById('control-view').classList.contains('active');
    const isDashboard = document.getElementById('dashboard-view').classList.contains('active');
    const pairs = [
        ['nav-control', isControl],
        ['nav-dashboard', isDashboard],
        ['nav-pill-control', isControl],
        ['nav-pill-dashboard', isDashboard]
    ];
    pairs.forEach(([id, active]) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.classList.toggle('active', active);
        if (el.getAttribute('role') === 'tab') {
            el.setAttribute('aria-selected', active ? 'true' : 'false');
        }
    });
}

// Render employee color legend chips (non-interactive; logged-in user is auto-selected via Firestore)
function renderUserOptions() {
    const container = document.querySelector('.options-container');
    if (!container) return;
    container.innerHTML = '';

    const rootStyle = getComputedStyle(document.documentElement);
    users.forEach(u => {
        const isSelf = !!(loggedInProfile && loggedInProfile.key === u);
        const el = document.createElement('div');
        el.className = 'legend-chip' + (isSelf ? ' is-self' : '');
        el.dataset.user = u;

        const dot = document.createElement('span');
        dot.className = 'dot';
        dot.setAttribute('aria-hidden', 'true');
        const cssVar = rootStyle.getPropertyValue(`--${u}`).trim();
        dot.style.background = userColors[u] || cssVar || '#64748b';
        el.appendChild(dot);

        const label = document.createElement('span');
        label.textContent = userDataLabelMap[u] || u.toUpperCase();
        el.appendChild(label);

        if (isSelf) {
            const tag = document.createElement('span');
            tag.className = 'legend-self-tag';
            tag.textContent = 'Anda';
            el.appendChild(tag);
        }

        container.appendChild(el);
    });

    updateActiveToolIndicator();
}

// Contrast utilities (WCAG) — return contrast ratio and recommended text color
function hexToRgb(hex) {
    const h = hex.replace('#', '');
    const bigint = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
}
function luminance(r, g, b) {
    const a = [r, g, b].map(v => {
        v /= 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}
function contrastRatio(hex1, hex2) {
    const c1 = hexToRgb(hex1); const c2 = hexToRgb(hex2);
    const L1 = luminance(c1.r, c1.g, c1.b); const L2 = luminance(c2.r, c2.g, c2.b);
    const light = Math.max(L1, L2); const dark = Math.min(L1, L2);
    return (light + 0.05) / (dark + 0.05);
}
function recommendedTextColor(bgHex) {
    const whiteRatio = contrastRatio(bgHex, '#ffffff');
    const blackRatio = contrastRatio(bgHex, '#000000');
    return whiteRatio >= blackRatio ? '#ffffff' : '#000000';
}

// Render the user list in settings panel (with edit/delete buttons)
function renderUserList() {
    const list = document.getElementById('user-list');
    if (!list) return;
    list.innerHTML = '';
    users.forEach(u => {
        const item = document.createElement('div');
        item.className = 'user-item';
        const left = document.createElement('div'); left.className = 'left';
        const dot = document.createElement('span'); dot.className = 'dot';
        dot.style.background = userColors[u] || '#777';
        left.appendChild(dot);
        const txt = document.createElement('div'); txt.innerText = `${userDataLabelMap[u] || u.toUpperCase()} (${u})`; left.appendChild(txt);
        item.appendChild(left);

        const actions = document.createElement('div'); actions.className = 'actions';
        const editBtn = document.createElement('button'); editBtn.className = 'edit'; editBtn.innerText = 'Edit';
        const delBtn = document.createElement('button'); delBtn.className = 'del'; delBtn.innerText = 'Hapus';
        actions.appendChild(editBtn); actions.appendChild(delBtn);
        item.appendChild(actions);

        // edit handler
        editBtn.onclick = () => {
            const nameEl = document.getElementById('new-user-name');
            const labelEl = document.getElementById('new-user-label');
            const colorEl = document.getElementById('new-user-color');
            if (nameEl) nameEl.value = u;
            if (labelEl) labelEl.value = (userDataLabelMap[u] || u.toUpperCase());
            if (colorEl) colorEl.value = (userColors[u] || '#777');
            // toggle buttons
            const addBtn = document.getElementById('add-user-btn');
            const cancelBtn = document.getElementById('cancel-edit-btn');
            addBtn.innerText = 'Simpan'; addBtn.dataset.editing = u;
            if (cancelBtn) cancelBtn.style.display = 'inline-block';
        };

        delBtn.onclick = async () => {
            const ok = await showConfirm(
                `Hapus karyawan ${(userDataLabelMap[u] || u.toUpperCase())} beserta seluruh jadwal liburnya?`,
                { title: 'Hapus Karyawan', confirmText: 'Ya, Hapus', danger: true }
            );
            if (ok) {
                deleteUser(u);
            }
        };

        list.appendChild(item);
    });
}

// Load saved users/colors/labels from localStorage
function loadSavedUsers() {
    try {
        // Prefer Firebase if available
        if (db) {
            db.ref('settings/users').once('value').then(snapshot => {
                const val = snapshot.val();
                if (val) {
                    const snapshotKeys = Object.keys(val);
                    const colors = {};
                    const labels = {};
                    let local = null;
                    try { local = JSON.parse(localStorage.getItem('jadwal_users')); } catch (e) { local = null; }
                    const mergedUsers = [];
                    snapshotKeys.forEach(k => mergedUsers.push(k));
                    if (local && Array.isArray(local.users)) {
                        local.users.forEach(k => {
                            if (!mergedUsers.includes(k)) mergedUsers.push(k);
                        });
                    }
                    mergedUsers.forEach(k => {
                        const entry = val[k] || {};
                        const localColor = (local && local.colors && local.colors[k]) ? local.colors[k] : null;
                        const localLabel = (local && local.labels && local.labels[k]) ? local.labels[k] : null;
                        colors[k] = localColor || entry.color || (userColors[k] || '#777');
                        labels[k] = localLabel || entry.label || k.toUpperCase();
                    });
                    users = mergedUsers;
                    userColors = Object.assign({}, userColors, colors);
                    userDataLabelMap = Object.assign({}, userDataLabelMap, labels);
                    ensureLoggedInUserRegistered();
                    saveUsersToStorage();
                    renderUserOptions();
                    renderUserList();
                    renderCalendar();
                    updateDashboard();
                }
            }).catch(e => console.warn('loadSavedUsers firebase read failed', e));
        }
        // Always merge localStorage as fallback / offline edits
        const raw = localStorage.getItem('jadwal_users');
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.users && Array.isArray(parsed.users)) users = parsed.users;
            if (parsed.colors) userColors = Object.assign({}, userColors, parsed.colors);
            if (parsed.labels) userDataLabelMap = Object.assign({}, userDataLabelMap, parsed.labels);
        }
    } catch (e) { console.warn('loadSavedUsers error', e); }
}

// Save users/colors/labels to localStorage (and optionally sync to RTDB)
function saveUsersToStorage(options = {}) {
    const syncRemote = options.syncRemote !== false;
    try {
        localStorage.setItem('jadwal_users', JSON.stringify({ users, colors: userColors, labels: userDataLabelMap }));
        // Also persist to Firebase for cross-client sync
        if (syncRemote && db) {
            const obj = {};
            users.forEach(u => {
                obj[u] = { label: userDataLabelMap[u] || u.toUpperCase(), color: userColors[u] || '#777' };
            });
            writeFirebaseSet('settings/users', obj).catch(e => console.warn('saveUsersToFirebase failed', e));
        }
    } catch (e) { console.warn('saveUsersToStorage error', e); }
}

// Add a new user (name: id string, label: display, color: hex)
function addUser(name, label, color) {
    if (!name) return { ok: false, msg: 'Nama user diperlukan' };
    const key = name.toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z0-9_-]{2,24}$/.test(key)) return { ok: false, msg: 'Nama hanya huruf/angka/-/_ (2-24 karakter)' };
    if (users.includes(key)) return { ok: false, msg: 'User sudah ada' };
    users.push(key);
    userColors[key] = color || '#777';
    userDataLabelMap[key] = label || key.toUpperCase();
    saveUsersToStorage();
    renderUserOptions();
    renderUserList();
    renderCalendar();
    addLogEntry(null, 'user:add', key);
    return { ok: true };
}

// Edit existing user
function editUser(oldKey, name, label, color) {
    if (!oldKey) return { ok: false, msg: 'User tidak ditemukan' };
    const newKey = name.toLowerCase().replace(/\s+/g, '-');
    if (!/^[a-z0-9_-]{2,24}$/.test(newKey)) return { ok: false, msg: 'Nama hanya huruf/angka/-/_ (2-24 karakter)' };
    if (newKey !== oldKey && users.includes(newKey)) return { ok: false, msg: 'Nama baru sudah ada' };
    const idx = users.indexOf(oldKey);
    if (idx === -1) return { ok: false, msg: 'User tidak ditemukan' };
    users[idx] = newKey;
    userColors[newKey] = color || userColors[oldKey] || '#777';
    userDataLabelMap[newKey] = label || userDataLabelMap[oldKey] || newKey.toUpperCase();
    if (newKey !== oldKey) {
        delete userColors[oldKey];
        delete userDataLabelMap[oldKey];
        Object.keys(allData).forEach(date => {
            if (allData[date] === oldKey) {
                allData[date] = newKey;
                if (db) writeFirebaseSet('holidays/' + date, newKey).catch(() => { });
            }
        });
    }
    saveUsersToStorage();
    renderUserOptions();
    renderUserList();
    renderCalendar();
    addLogEntry(null, 'user:edit', newKey, { oldKey: oldKey });
    return { ok: true };
}

// Delete user
function deleteUser(key) {
    const idx = users.indexOf(key);
    if (idx === -1) return { ok: false, msg: 'User tidak ditemukan' };
    users.splice(idx, 1);
    delete userColors[key];
    delete userDataLabelMap[key];
    Object.keys(allData).forEach(date => {
        if (allData[date] === key) {
            delete allData[date];
            if (db) writeFirebaseRemove('holidays/' + date).catch(() => { });
        }
    });
    saveUsersToStorage();
    renderUserOptions();
    renderUserList();
    renderCalendar();
    addLogEntry(null, 'user:delete', key);
    return { ok: true };
}

function updateDashboard() {
    const monthVal = document.getElementById('filter-month').value;
    const container = document.getElementById('stats-container');
    container.innerHTML = '';
    const counts = {};
    users.forEach(u => counts[u] = 0);
    Object.keys(allData).forEach(date => {
        if (date.startsWith(`${currentYear}-${monthVal}`)) {
            const user = allData[date];
            if (counts[user] !== undefined) counts[user]++;
        }
    });
    const rootStyle = getComputedStyle(document.documentElement);
    users.forEach(u => {
        const count = counts[u] || 0;
        const pct = Math.min(100, Math.round((count / MAX_PER_MONTH) * 100));
        const color = userColors[u] || rootStyle.getPropertyValue(`--${u}`).trim() || '#3b82f6';
        const isFull = count >= MAX_PER_MONTH;

        const card = document.createElement('div');
        card.className = 'stat-card';
        card.innerHTML = `
            <div class="stat-card-top">
                <div class="stat-user-meta">
                    <span class="stat-dot" style="background:${color}" aria-hidden="true"></span>
                    <h4>${(userDataLabelMap[u] || u).toUpperCase()}</h4>
                </div>
                <span class="stat-quota-badge${isFull ? ' is-full' : ''}">${count}/${MAX_PER_MONTH}</span>
            </div>
            <div class="stat-card-value">
                <span class="count">${count}</span>
                <span class="count-unit">hari libur · ${currentYear}</span>
            </div>
            <div class="stat-progress-track" aria-hidden="true">
                <div class="stat-progress-bar" style="width:${pct}%; background:${color};"></div>
            </div>
        `;
        container.appendChild(card);
    });
}

function init() {
    // Ensure initial view visibility in case CSS classes and inline styles mismatch
    ensureInitialView();
    // Sync year dropdown secara otomatis berdasarkan tahun saat ini (jika ada di pilihan)
    const yearSelect = document.getElementById('select-year');
    if (yearSelect) {
        const nowYear = new Date().getFullYear().toString();
        // Cek apakah tahun saat ini ada dalam opsi dropdown
        const optionExists = Array.from(yearSelect.options).some(opt => opt.value === nowYear);
        if (optionExists) {
            yearSelect.value = nowYear;
        }
        currentYear = parseInt(yearSelect.value, 10) || 2026;
    }
    // Load saved users (from previous sessions)
    loadSavedUsers();
    // Start monitoring connection to Firebase (updates `firebaseConnected`)
    monitorFirebaseConnection();
    // Load and render local logs
    loadLogs();
    // populate user filter options
    try {
        const uf = document.getElementById('log-filter-user');
        if (uf) {
            uf.innerHTML = '<option value="">Semua Karyawan</option>';
            users.forEach(u => {
                const opt = document.createElement('option'); opt.value = u; opt.innerText = (userDataLabelMap[u] || u.toUpperCase()) + ` (${u})`;
                uf.appendChild(opt);
            });
            uf.onchange = () => renderLogs();
        }
        const tf = document.getElementById('log-filter-type'); if (tf) tf.onchange = () => renderLogs();

        // Time filter controls (new)
        const timeF = document.getElementById('log-filter-time');
        const startEl = document.getElementById('log-filter-start');
        const endEl = document.getElementById('log-filter-end');
        function hideDateInputs() {
            if (startEl) startEl.style.display = 'none';
            if (endEl) endEl.style.display = 'none';
        }
        function showDateInputs() {
            if (startEl) startEl.style.display = 'inline-block';
            if (endEl) endEl.style.display = 'inline-block';
        }
        if (timeF) {
            timeF.onchange = () => {
                if (timeF.value === 'custom') showDateInputs(); else hideDateInputs();
                renderLogs();
            };
        }
        if (startEl) startEl.onchange = () => renderLogs();
        if (endEl) endEl.onchange = () => renderLogs();
        // ensure date inputs hidden by default
        hideDateInputs();
    } catch (e) { }
    renderLogs();
    // One-time check: if db exists but not connected yet, warn the user
    if (db) {
        try {
            db.ref('.info/connected').once('value').then(snap => {
                if (!snap.val()) {
                    console.warn('Firebase initial connection: not connected (will monitor for reconnect).');
                }
            }).catch(e => console.warn('Initial connection check failed', e));
        } catch (e) { console.warn('Initial connection check error', e); }
    }
    const filterMonth = document.getElementById('filter-month');
    months.forEach((m, idx) => {
        filterMonth.innerHTML += `<option value="${String(idx + 1).padStart(2, '0')}">${m}</option>`;
    });
    filterMonth.value = String(new Date().getMonth() + 1).padStart(2, '0');

    const modeAssignBtn = document.getElementById('mode-assign-btn');
    const modeDeleteBtn = document.getElementById('mode-delete-btn');
    if (modeAssignBtn) modeAssignBtn.onclick = () => setActionMode('assign');
    if (modeDeleteBtn) modeDeleteBtn.onclick = () => setActionMode('delete');
    setActionMode('assign');

    // Render employee color legend based on saved or default users
    renderUserOptions();
    // Render settings user list (if present in DOM)
    renderUserList();
    // Make site title clickable to open Penjadwalan (control view)
    try {
        const siteTitle = document.getElementById('site-title');
        if (siteTitle) {
            siteTitle.onclick = () => { switchView('control-view'); };
            siteTitle.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); switchView('control-view'); } };
        }
    } catch (e) { /* ignore */ }
    // Ensure calendar is rendered initially
    try { renderCalendar(); } catch (e) { }

    // Wire settings drawer toggle buttons.
    const openBtn = document.getElementById('open-settings-btn');
    const navPillSettings = document.getElementById('nav-pill-settings');
    function showDrawer() {
        const dd = document.getElementById('myDropdown');
        if (dd) dd.classList.remove('show');
        const overlayEl = document.getElementById('settings-overlay');
        const drawerEl = document.getElementById('settings-drawer');
        try { renderUserOptions(); } catch (e) { /* ignore if not present yet */ }
        try { renderUserList(); } catch (e) { /* ignore if not present yet */ }
        if (overlayEl) overlayEl.style.display = 'block';
        if (drawerEl) drawerEl.setAttribute('aria-hidden', 'false');
    }
    function hideDrawer() {
        const overlayEl = document.getElementById('settings-overlay');
        const drawerEl = document.getElementById('settings-drawer');
        if (overlayEl) overlayEl.style.display = 'none';
        if (drawerEl) drawerEl.setAttribute('aria-hidden', 'true');
    }
    if (openBtn) openBtn.onclick = showDrawer;
    if (navPillSettings) navPillSettings.onclick = showDrawer;
    document.addEventListener('click', (e) => {
        if (!e.target) return;
        if (e.target.id === 'settings-overlay' || (e.target.closest && e.target.closest('#close-settings-btn'))) {
            hideDrawer();
        }
    });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideDrawer(); });

    // Hook up add-user UI
    const addBtn = document.getElementById('add-user-btn');
    if (addBtn) {
        addBtn.onclick = async () => {
            const nameEl = document.getElementById('new-user-name');
            const labelEl = document.getElementById('new-user-label');
            const colorEl = document.getElementById('new-user-color');
            const name = nameEl ? nameEl.value.trim() : '';
            const label = labelEl ? labelEl.value.trim() : '';
            const color = colorEl ? colorEl.value : '#777';
            const editingKey = addBtn.dataset.editing;
            if (editingKey) {
                const res = editUser(editingKey, name, label, color);
                if (!res.ok) showToast(res.msg, 'error');
                else {
                    addBtn.innerText = 'Tambah'; delete addBtn.dataset.editing;
                    const cancelBtn = document.getElementById('cancel-edit-btn'); if (cancelBtn) cancelBtn.style.display = 'none';
                    if (nameEl) nameEl.value = ''; if (labelEl) labelEl.value = '';
                    renderUserList();
                }
            } else {
                const recommended = recommendedTextColor(color);
                const ratio = contrastRatio(color, recommended === '#ffffff' ? '#ffffff' : '#000000');
                if (ratio < 3) {
                    const proceed = await showConfirm('Kontras warna rendah (kurang dari 3:1). Tetap lanjut?', { title: 'Kontras Warna Rendah' });
                    if (!proceed) return;
                }
                const res = addUser(name, label, color);
                if (!res.ok) showToast(res.msg, 'error');
                else {
                    if (nameEl) nameEl.value = '';
                    if (labelEl) labelEl.value = '';
                    renderUserList();
                }
            }
        };
    }
    const cancelBtn = document.getElementById('cancel-edit-btn');
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            const addBtn = document.getElementById('add-user-btn');
            if (addBtn) { addBtn.innerText = 'Tambah'; delete addBtn.dataset.editing; }
            cancelBtn.style.display = 'none';
            const nameEl = document.getElementById('new-user-name'); const labelEl = document.getElementById('new-user-label');
            if (nameEl) nameEl.value = ''; if (labelEl) labelEl.value = '';
        };
    }
    if (!db) {
        console.warn('Firebase `db` not available. Rendering calendar with local state only.');
        allData = {};
        renderCalendar();
        updateDashboard();
        return;
    }

    // Listen for remote audit logs and merge into local logs
    try {
        db.ref('audit/logs').limitToLast(200).on('value', (snap) => {
            const val = snap.val();
            if (!val) return;
            const cutoff = Date.now() - (LOG_RETENTION_DAYS * 24 * 60 * 60 * 1000);
            const remoteAll = Object.entries(val || {}).map(([k, v]) => v).filter(r => r && r.ts && r.ts >= cutoff);
            const map = {};
            localLogs.forEach(l => { const k = `${l.ts}|${l.action}|${l.subject}`; map[k] = l; });
            remoteAll.forEach(r => { const k = `${r.ts}|${r.action}|${r.subject}`; if (!map[k]) map[k] = r; });
            const merged = Object.values(map).sort((a, b) => b.ts - a.ts).slice(0, 500);
            localLogs = merged;
            try { pruneLocalLogs(); localStorage.setItem('jadwal_logs', JSON.stringify(localLogs)); } catch (e) { }
            renderLogs();
        });
    } catch (e) { console.warn('audit logs listener failed', e); }

    // Listen for holidays updates
    db.ref('holidays').on('value', (snapshot) => {
        allData = snapshot.val() || {};
        renderCalendar();
        updateDashboard();
    });

    // Listen for user settings updates and sync
    db.ref('settings/users').on('value', (snapshot) => {
        const val = snapshot.val();
        if (val) {
            const loadedUsers = [];
            const colors = {};
            const labels = {};
            Object.keys(val).forEach(k => {
                loadedUsers.push(k);
                const entry = val[k] || {};
                colors[k] = entry.color || (userColors[k] || '#777');
                labels[k] = entry.label || k.toUpperCase();
            });
            users = loadedUsers;
            userColors = Object.assign({}, userColors, colors);
            userDataLabelMap = Object.assign({}, userDataLabelMap, labels);
            ensureLoggedInUserRegistered();
            saveUsersToStorage({ syncRemote: false });
            renderUserOptions();
            renderUserList();
            renderCalendar();
            updateDashboard();
            try {
                const uf = document.getElementById('log-filter-user');
                if (uf) {
                    const sel = uf.value || '';
                    uf.innerHTML = '<option value="">Semua Karyawan</option>';
                    users.forEach(u => {
                        const opt = document.createElement('option'); opt.value = u; opt.innerText = (userDataLabelMap[u] || u.toUpperCase()) + ` (${u})`;
                        uf.appendChild(opt);
                    });
                    uf.value = sel;
                }
            } catch (e) { }
        }
    });
    // Run one-time remote pruning to enforce retention policy
    try { pruneOldLogsRemote(); } catch (e) { console.warn('initial prune failed', e); }
}

function detachFirebaseListeners() {
    if (!db) return;
    try { db.ref('.info/connected').off(); } catch (e) { /* ignore */ }
    try { db.ref('audit/logs').off(); } catch (e) { /* ignore */ }
    try { db.ref('holidays').off(); } catch (e) { /* ignore */ }
    try { db.ref('settings/users').off(); } catch (e) { /* ignore */ }
}

async function logout() {
    const dd = document.getElementById("myDropdown");
    if (dd) dd.classList.remove("show");
    const ok = await showConfirm('Apakah Anda yakin ingin keluar dari sesi saat ini?', {
        title: 'Keluar Akun',
        confirmText: 'Ya, Keluar',
        danger: true
    });
    if (!ok) return;
    detachFirebaseListeners();
    if (auth) {
        auth.signOut()
            .then(() => {
                window.location.replace('login.html');
            })
            .catch(err => {
                console.warn('Logout failed', err);
                showToast('Gagal keluar: ' + (err && err.message ? err.message : err), 'error');
            });
    } else {
        window.location.replace('login.html');
    }
}

initThemeToggle();

function startAppWithAuthGuard() {
    if (!auth) {
        window.location.replace('login.html');
        return;
    }
    auth.onAuthStateChanged((user) => {
        if (!user) {
            currentAuthUser = null;
            loggedInProfile = null;
            selectedUser = '';
            actionMode = 'assign';
            detachFirebaseListeners();
            window.location.replace('login.html');
            return;
        }
        currentAuthUser = user;
        const userEmailEl = document.getElementById('nav-user-email');
        if (userEmailEl) {
            userEmailEl.textContent = user.email || '';
            userEmailEl.title = user.email || 'Akun aktif';
        }
        document.body.classList.remove('auth-pending');
        const loader = document.getElementById('auth-guard-loader');
        if (loader) loader.style.display = 'none';

        if (!appInitialized) {
            appInitialized = true;
            init();
        }
        loadLoggedInUserProfile(user);
    });
}
startAppWithAuthGuard();

// Fungsi untuk membuka/menutup dropdown
function toggleDropdown() {
    const dropdown = document.getElementById("myDropdown");
    const trigger = document.getElementById("menu-trigger-btn");
    if (!dropdown) return;
    const isOpen = dropdown.classList.toggle("show");
    if (trigger) trigger.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
}

// Menutup dropdown jika user mengklik area lain di layar
window.addEventListener('click', function (event) {
    if (!event.target || !event.target.closest || !event.target.closest('.dropbtn')) {
        const dropdowns = document.getElementsByClassName("dropdown-content");
        for (let i = 0; i < dropdowns.length; i++) {
            let openDropdown = dropdowns[i];
            if (openDropdown.classList.contains('show')) {
                openDropdown.classList.remove('show');
            }
        }
        const trigger = document.getElementById("menu-trigger-btn");
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
    }
});

// Fungsi switchView yang sudah disempurnakan
function switchView(viewId) {
    const cv = document.getElementById('control-view');
    const dv = document.getElementById('dashboard-view');
    if (cv) { cv.style.display = 'none'; cv.classList.remove('active'); }
    if (dv) { dv.style.display = 'none'; dv.classList.remove('active'); }

    const el = document.getElementById(viewId);
    if (el) { el.style.display = 'block'; el.classList.add('active'); }

    const isControl = viewId === 'control-view';
    const isDashboard = viewId === 'dashboard-view';

    [['nav-control', isControl], ['nav-dashboard', isDashboard], ['nav-pill-control', isControl], ['nav-pill-dashboard', isDashboard]].forEach(([id, active]) => {
        const node = document.getElementById(id);
        if (!node) return;
        node.classList.toggle('active', active);
        if (node.getAttribute('role') === 'tab') {
            node.setAttribute('aria-selected', active ? 'true' : 'false');
        }
    });

    if (isDashboard) {
        updateDashboard();
    }

    const dd = document.getElementById("myDropdown");
    if (dd) dd.classList.remove("show");
    const trigger = document.getElementById("menu-trigger-btn");
    if (trigger) trigger.setAttribute('aria-expanded', 'false');

    try {
        const overlay = document.getElementById('settings-overlay');
        const drawer = document.getElementById('settings-drawer');
        if (overlay) overlay.style.display = 'none';
        if (drawer) drawer.setAttribute && drawer.setAttribute('aria-hidden', 'true');
    } catch (e) { /* ignore */ }
}