(function () {
    const auth = window.auth || (typeof firebase !== 'undefined' && typeof firebase.auth === 'function' ? firebase.auth() : null);

    const form = document.getElementById('login-form');
    const emailInput = document.getElementById('login-email');
    const passwordInput = document.getElementById('login-password');
    const submitBtn = document.getElementById('login-submit-btn');
    const submitBtnText = submitBtn ? submitBtn.querySelector('.btn-login-text') : null;
    const errorBox = document.getElementById('login-error');
    const togglePasswordBtn = document.getElementById('toggle-password-btn');
    const eyeShow = document.getElementById('eye-icon-show');
    const eyeHide = document.getElementById('eye-icon-hide');
    const loader = document.getElementById('auth-guard-loader');

    // Theme toggle support on login page
    function syncThemeIcons() {
        const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
        const moon = document.getElementById('theme-icon-moon');
        const sun = document.getElementById('theme-icon-sun');
        if (moon) moon.style.display = isDark ? 'none' : 'block';
        if (sun) sun.style.display = isDark ? 'block' : 'none';
    }
    const themeToggleBtn = document.getElementById('theme-toggle-btn');
    syncThemeIcons();
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener('click', function () {
            const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
            const next = isDark ? 'light' : 'dark';
            if (next === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
            else document.documentElement.removeAttribute('data-theme');
            try { localStorage.setItem('jadwal_theme', next); } catch (e) { }
            syncThemeIcons();
        });
    }

    function revealLoginPage() {
        document.body.classList.remove('auth-pending');
        if (loader) loader.style.display = 'none';
    }

    function showError(message) {
        if (!errorBox) return;
        errorBox.textContent = message;
        errorBox.style.display = 'block';
    }

    function clearError() {
        if (!errorBox) return;
        errorBox.textContent = '';
        errorBox.style.display = 'none';
    }

    function setLoading(isLoading) {
        if (!submitBtn) return;
        submitBtn.disabled = isLoading;
        submitBtn.classList.toggle('is-loading', isLoading);
        if (submitBtnText) {
            submitBtnText.textContent = isLoading ? 'Memproses...' : 'Masuk';
        }
    }

    function mapAuthError(err) {
        const code = err && err.code ? err.code : '';
        switch (code) {
            case 'auth/invalid-email':
                return 'Format email tidak valid.';
            case 'auth/user-disabled':
                return 'Akun ini telah dinonaktifkan. Hubungi Admin.';
            case 'auth/user-not-found':
            case 'auth/wrong-password':
            case 'auth/invalid-credential':
            case 'auth/invalid-login-credentials':
                return 'Email atau password salah.';
            case 'auth/too-many-requests':
                return 'Terlalu banyak percobaan login. Silakan coba lagi beberapa saat.';
            case 'auth/network-request-failed':
                return 'Gagal terhubung ke server. Periksa koneksi internet Anda.';
            default:
                return 'Gagal login. Periksa kembali email dan password Anda.';
        }
    }

    if (togglePasswordBtn && passwordInput) {
        togglePasswordBtn.addEventListener('click', function () {
            const isHidden = passwordInput.type === 'password';
            passwordInput.type = isHidden ? 'text' : 'password';
            if (eyeShow) eyeShow.style.display = isHidden ? 'none' : 'block';
            if (eyeHide) eyeHide.style.display = isHidden ? 'block' : 'none';
            togglePasswordBtn.setAttribute('aria-label', isHidden ? 'Sembunyikan password' : 'Tampilkan password');
            togglePasswordBtn.setAttribute('title', isHidden ? 'Sembunyikan password' : 'Tampilkan password');
        });
    }

    if (emailInput) emailInput.addEventListener('input', clearError);
    if (passwordInput) passwordInput.addEventListener('input', clearError);

    if (!auth) {
        revealLoginPage();
        showError('Layanan autentikasi Firebase tidak tersedia. Muat ulang halaman.');
        if (submitBtn) submitBtn.disabled = true;
        return;
    }

    // Jika user sudah login, langsung arahkan ke halaman utama
    auth.onAuthStateChanged(function (user) {
        if (user) {
            window.location.replace('index.html');
            return;
        }
        revealLoginPage();
        if (emailInput) emailInput.focus();
    });

    if (form) {
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            clearError();

            const email = emailInput ? emailInput.value.trim() : '';
            const password = passwordInput ? passwordInput.value : '';

            if (!email) {
                showError('Silakan masukkan email terlebih dahulu.');
                if (emailInput) emailInput.focus();
                return;
            }
            if (!password) {
                showError('Silakan masukkan password terlebih dahulu.');
                if (passwordInput) passwordInput.focus();
                return;
            }

            setLoading(true);
            auth.signInWithEmailAndPassword(email, password)
                .then(function () {
                    window.location.replace('index.html');
                })
                .catch(function (err) {
                    setLoading(false);
                    showError(mapAuthError(err));
                });
        });
    }
})();
