import {
  fetchAuthConfig,
  fetchAuthMe,
  loginAccount,
  loginWithGoogle,
  logoutAccount,
  registerAccount,
  saveUserProfile,
} from './api.js';
import { el } from './dom.js';

let gsiLoadedPromise = null;

function ensureGoogleScriptLoaded() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiLoadedPromise) return gsiLoadedPromise;
  gsiLoadedPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Gagal memuat Google Identity Services.'));
    document.head.appendChild(script);
  });
  return gsiLoadedPromise;
}

export function initAuthController({ onAuthChange, onTrackAccount }) {
  const dialog = document.getElementById('auth-dialog');
  const btnClose = document.getElementById('btn-close-auth');
  const btnOpenTopbar = document.getElementById('btn-open-auth');
  const bodyEl = document.getElementById('auth-dialog-body');

  const authState = {
    config: { googleEnabled: false, googleClientId: null, registrationEnabled: true, guestEnabled: true },
    authenticated: false,
    mode: 'guest',
    user: null,
    activeTab: 'login',
    errorMsg: '',
    infoMsg: '',
  };

  function updateAccountTriggers() {
    const labelEl = document.getElementById('auth-pill-label');
    const subEl = document.getElementById('auth-pill-sub');
    if (labelEl) {
      labelEl.textContent = authState.authenticated
        ? authState.user?.name || authState.user?.email || 'Akun aktif'
        : 'Mode Tamu · Masuk';
    }
    if (subEl) {
      subEl.textContent = authState.authenticated
        ? authState.mode === 'google'
          ? 'Google OAuth'
          : 'Akun Email'
        : 'Masuk Gmail / Daftar';
    }
  }

  async function renderDialogBody() {
    if (!bodyEl) return;
    bodyEl.replaceChildren();

    if (authState.authenticated && authState.user) {
      const logoutBtn = el(
        'button',
        {
          type: 'button',
          className: 'btn btn-secondary',
          onclick: async () => {
            await logoutAccount().catch(() => {});
            authState.authenticated = false;
            authState.mode = 'guest';
            authState.user = null;
            authState.infoMsg = 'Anda kini menggunakan Mode Tamu.';
            updateAccountTriggers();
            if (typeof onAuthChange === 'function') onAuthChange(authState);
            renderDialogBody();
          },
        },
        'Keluar (Beralih ke Mode Tamu)'
      );

      bodyEl.appendChild(
        el(
          'div',
          { className: 'stack-list' },
          el(
            'div',
            { className: 'result-block' },
            el(
              'div',
              { className: 'list-card-head' },
              el('strong', {}, authState.user.name),
              el('span', { className: 'mono-badge badge-safe' }, authState.mode === 'google' ? 'Google OAuth' : 'Akun Email')
            ),
            el('div', { className: 'meta-mono' }, authState.user.email),
            el(
              'p',
              { className: 'section-mini-note' },
              `Lokasi tersimpan tersinkron ke server: ${(authState.user.savedLocations || []).length} titik.`
            )
          ),
          el('div', { className: 'btn-row' }, logoutBtn)
        )
      );
      return;
    }

    // Tabs: Login / Register
    const tabBar = el(
      'div',
      { className: 'auth-tabs', role: 'tablist' },
      el(
        'button',
        {
          type: 'button',
          className: `tab-btn${authState.activeTab === 'login' ? ' is-active' : ''}`,
          onclick: () => {
            authState.activeTab = 'login';
            authState.errorMsg = '';
            renderDialogBody();
          },
        },
        'Masuk Email / Gmail'
      ),
      el(
        'button',
        {
          type: 'button',
          className: `tab-btn${authState.activeTab === 'register' ? ' is-active' : ''}`,
          onclick: () => {
            authState.activeTab = 'register';
            authState.errorMsg = '';
            renderDialogBody();
          },
        },
        'Buat Akun Baru'
      )
    );

    // Section 1: Google OAuth 2.0 (Real GSI or setup guide)
    const googleSlot = el('div', { className: 'google-btn-wrap', id: 'google-gsi-container' });
    const googleBox = el(
      'div',
      { className: 'result-block' },
      el(
        'div',
        { className: 'list-card-head' },
        el('strong', {}, 'Masuk Cepat dengan Akun Google (OAuth 2.0)'),
        el(
          'span',
          { className: `mono-badge ${authState.config.googleEnabled ? 'badge-safe' : 'badge-warn'}` },
          authState.config.googleEnabled ? 'OAuth Aktif' : 'Menunggu Client ID'
        )
      ),
      authState.config.googleEnabled
        ? el(
            'div',
            { className: 'stack-list' },
            el('p', { className: 'section-mini-note' }, 'Gunakan akun Gmail Anda untuk menyinkronkan lokasi pemantauan dan tas siaga secara aman.'),
            googleSlot
          )
        : el(
            'div',
            { className: 'stack-list' },
            el(
              'p',
              { className: 'section-mini-note' },
              'Verifikasi token Google OIDC (JWKS RS256) sudah aktif di server. Agar tombol popup Gmail muncul, admin cukup memasang variabel GOOGLE_CLIENT_ID.'
            ),
            el(
              'details',
              { className: 'google-guide-box' },
              el('summary', {}, 'Lihat panduan 3 menit mengaktifkan Login Google Gmail'),
              el(
                'ol',
                { className: 'step-list' },
                el('li', {}, 'Buka Google Cloud Console > APIs & Services > Credentials > Create OAuth Client ID (Web application).'),
                el('li', {}, 'Isi Authorized JavaScript Origins dengan URL aplikasi Anda (mis. http://localhost:3000 dan https://gema-siaga.panjiaji90.workers.dev).'),
                el('li', {}, 'Salin Client ID ke GOOGLE_CLIENT_ID pada .env atau Cloudflare Workers env, lalu deploy ulang.')
              )
            )
          )
    );

    // Section 2: Email/Password form
    const nameInput = el('input', {
      type: 'text',
      id: 'auth-name',
      placeholder: 'Nama lengkap (min 2 karakter)',
      maxlength: '60',
      required: authState.activeTab === 'register',
    });
    const emailInput = el('input', {
      type: 'email',
      id: 'auth-email',
      placeholder: 'nama@gmail.com',
      maxlength: '120',
      required: true,
    });
    const passInput = el('input', {
      type: 'password',
      id: 'auth-password',
      placeholder: 'Minimal 8 karakter',
      minlength: '8',
      maxlength: '128',
      required: true,
    });

    const authForm = el(
      'form',
      {
        className: 'stack-list',
        onsubmit: async (e) => {
          e.preventDefault();
          authState.errorMsg = '';
          authState.infoMsg = '';
          try {
            const payload =
              authState.activeTab === 'register'
                ? await registerAccount({
                    name: nameInput.value.trim(),
                    email: emailInput.value.trim(),
                    password: passInput.value,
                  })
                : await loginAccount({
                    email: emailInput.value.trim(),
                    password: passInput.value,
                  });
            authState.authenticated = true;
            authState.mode = payload.mode || 'email';
            authState.user = payload.user;
            if (typeof onTrackAccount === 'function') onTrackAccount();
            updateAccountTriggers();
            dialog.close();
            if (typeof onAuthChange === 'function') onAuthChange({ ...authState, fromInteractiveLogin: true });
          } catch (err) {
            authState.errorMsg = err.message;
            renderDialogBody();
          }
        },
      },
      authState.activeTab === 'register'
        ? el('div', { className: 'form-field' }, el('label', { for: 'auth-name' }, 'Nama tampilan'), nameInput)
        : null,
      el('div', { className: 'form-field' }, el('label', { for: 'auth-email' }, 'Alamat email'), emailInput),
      el('div', { className: 'form-field' }, el('label', { for: 'auth-password' }, 'Kata sandi'), passInput),
      el(
        'button',
        { type: 'submit', className: 'btn btn-primary', id: 'btn-auth-submit' },
        authState.activeTab === 'register' ? 'Buat Akun Sekarang' : 'Masuk dengan Email'
      )
    );

    // Section 3: Sign as Guest button
    const guestBtn = el(
      'button',
      {
        type: 'button',
        className: 'btn btn-secondary',
        id: 'btn-continue-guest',
        onclick: () => {
          authState.mode = 'guest';
          if (typeof onTrackAccount === 'function') onTrackAccount();
          updateAccountTriggers();
          dialog.close();
        },
      },
      'Lanjut sebagai Tamu (Tanpa Login)'
    );

    bodyEl.append(
      ...[
        authState.errorMsg ? el('div', { className: 'attribution-box badge-danger' }, authState.errorMsg) : null,
        authState.infoMsg ? el('div', { className: 'attribution-box badge-safe' }, authState.infoMsg) : null,
        googleBox,
        tabBar,
        authForm,
        el(
          'div',
          { className: 'guest-footer' },
          el('p', { className: 'section-mini-note' }, 'Akses darurat kebencanaan tetap terbuka 100% bagi pengguna tamu.'),
          guestBtn
        ),
      ].filter(Boolean)
    );

    if (authState.config.googleEnabled && authState.config.googleClientId) {
      ensureGoogleScriptLoaded()
        .then(() => {
          if (!window.google?.accounts?.id) return;
          window.google.accounts.id.initialize({
            client_id: authState.config.googleClientId,
            callback: async (resp) => {
              if (!resp?.credential) return;
              try {
                const payload = await loginWithGoogle(resp.credential);
                authState.authenticated = true;
                authState.mode = 'google';
                authState.user = payload.user;
                if (typeof onTrackAccount === 'function') onTrackAccount();
                updateAccountTriggers();
                dialog.close();
                if (typeof onAuthChange === 'function') onAuthChange({ ...authState, fromInteractiveLogin: true });
              } catch (err) {
                authState.errorMsg = err.message;
                renderDialogBody();
              }
            },
          });
          window.google.accounts.id.renderButton(googleSlot, {
            theme: 'outline',
            size: 'large',
            text: 'signin_with',
            locale: 'id',
            width: 300,
          });
        })
        .catch(() => {
          googleSlot.textContent = 'Skrip Google Sign-In terblokir jaringan; gunakan login email atau Mode Tamu.';
        });
    }
  }

  btnOpenTopbar?.addEventListener('click', () => {
    if (typeof onTrackAccount === 'function') onTrackAccount();
    renderDialogBody();
    dialog?.showModal();
  });
  btnClose?.addEventListener('click', () => dialog?.close());
  dialog?.addEventListener('click', (e) => {
    if (e.target === dialog) dialog.close();
  });

  return {
    async init() {
      const [cfg, me] = await Promise.all([
        fetchAuthConfig().catch(() => authState.config),
        fetchAuthMe().catch(() => ({ authenticated: false, mode: 'guest', user: null })),
      ]);
      authState.config = cfg;
      authState.authenticated = Boolean(me.authenticated);
      authState.mode = me.mode || 'guest';
      authState.user = me.user || null;
      updateAccountTriggers();
      if (typeof onAuthChange === 'function') onAuthChange(authState);
      return authState;
    },
    getState() {
      return authState;
    },
    openDialog(tab = 'login') {
      authState.activeTab = tab;
      authState.errorMsg = '';
      renderDialogBody();
      dialog?.showModal();
    },
    async syncProfile({ savedLocations, checklist }) {
      if (!authState.authenticated) return null;
      const res = await saveUserProfile({ savedLocations, checklist });
      if (res?.user) {
        authState.user = res.user;
      }
      return res;
    },
  };
}
