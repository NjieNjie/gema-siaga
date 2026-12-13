import { Eye, EyeOff, UserRound } from 'lucide';
import {
  fetchAuthConfig,
  fetchAuthMe,
  loginAccount,
  loginWithGoogle,
  logoutAccount,
  registerAccount,
  saveUserProfile,
} from './api.js';
import { createLucideSvg, el } from './dom.js';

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
    script.onerror = () => reject(new Error('Gagal memuat Google Sign-In.'));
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
    showPassword: false,
    errorMsg: '',
    infoMsg: '',
  };

  function updateAccountTriggers() {
    const labelEl = document.getElementById('auth-pill-label');
    const badgeEl = document.getElementById('auth-avatar-badge');
    if (labelEl) {
      labelEl.textContent = authState.authenticated
        ? authState.user?.name || authState.user?.email || 'Akun'
        : 'Masuk';
    }
    if (badgeEl) {
      badgeEl.classList.toggle('is-auth', Boolean(authState.authenticated));
      if (authState.authenticated && (authState.user?.name || authState.user?.email)) {
        const ch = String(authState.user.name || authState.user.email).trim().charAt(0).toUpperCase();
        badgeEl.textContent = ch || 'U';
      } else {
        badgeEl.replaceChildren(createLucideSvg(UserRound, 16));
      }
    }
  }

  async function switchToGuestMode() {
    await logoutAccount().catch(() => {});
    authState.authenticated = false;
    authState.mode = 'guest';
    authState.user = null;
    authState.infoMsg = '';
    authState.errorMsg = '';
    updateAccountTriggers();
    if (typeof onAuthChange === 'function') onAuthChange(authState);
    dialog?.close();
  }

  async function renderDialogBody() {
    if (!bodyEl) return;
    bodyEl.replaceChildren();

    if (authState.authenticated && authState.user) {
      const initial = String(authState.user.name || authState.user.email || 'U')
        .trim()
        .charAt(0)
        .toUpperCase();

      const headerBlock = el(
        'div',
        { className: 'auth-header' },
        el('h2', { className: 'auth-title' }, 'Akun GEMA-SIAGA Anda'),
        el('p', { className: 'auth-subtitle' }, 'Checklist Tas Siaga tersinkron aman ke akun ini.')
      );

      const profileCard = el(
        'div',
        { className: 'auth-card' },
        el(
          'div',
          { className: 'auth-profile-head' },
          el('div', { className: 'auth-avatar' }, initial),
          el(
            'div',
            { className: 'auth-profile-meta' },
            el('strong', {}, authState.user.name || 'Pengguna GEMA-SIAGA'),
            el('span', {}, authState.user.email),
            el(
              'span',
              { className: 'mono-badge badge-safe' },
              authState.mode === 'google' ? 'Terhubung Google' : 'Akun Email'
            )
          )
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'btn btn-secondary auth-logout-btn',
            id: 'btn-logout-guest',
            onclick: switchToGuestMode,
          },
          'Keluar'
        ),
        el(
          'button',
          {
            type: 'button',
            className: 'auth-link-btn auth-center-link',
            onclick: () => dialog?.close(),
          },
          'Tutup jendela'
        )
      );

      bodyEl.append(headerBlock, profileCard);
      return;
    }

    const isRegister = authState.activeTab === 'register';

    const headerBlock = el(
      'div',
      { className: 'auth-header' },
      el('h2', { className: 'auth-title', id: 'auth-dialog-title' }, isRegister ? 'Buat Akun GEMA-SIAGA' : 'Masuk ke GEMA-SIAGA'),
      el(
        'p',
        { className: 'auth-subtitle' },
        isRegister ? 'Sudah punya akun? ' : 'Belum punya akun? ',
        el(
          'button',
          {
            type: 'button',
            className: 'auth-link-btn',
            id: 'btn-auth-switch-mode',
            onclick: () => {
              authState.activeTab = isRegister ? 'login' : 'register';
              authState.errorMsg = '';
              authState.infoMsg = '';
              renderDialogBody();
            },
          },
          isRegister ? 'Masuk di sini' : 'Buat akun baru'
        )
      )
    );

    const nameInput = el('input', {
      type: 'text',
      id: 'auth-name',
      className: 'auth-input',
      placeholder: 'Contoh: Budi Santoso',
      maxlength: '60',
      required: isRegister,
    });

    const emailInput = el('input', {
      type: 'email',
      id: 'auth-email',
      className: 'auth-input',
      placeholder: 'nama@gmail.com',
      maxlength: '120',
      required: true,
    });

    const passInput = el('input', {
      type: authState.showPassword ? 'text' : 'password',
      id: 'auth-password',
      className: 'auth-input auth-input-password',
      placeholder: 'Minimal 8 karakter',
      minlength: '8',
      maxlength: '128',
      required: true,
    });

    const eyeBtn = el(
      'button',
      {
        type: 'button',
        className: 'password-toggle-btn',
        id: 'btn-toggle-password',
        'aria-label': authState.showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi',
        onclick: () => {
          authState.showPassword = !authState.showPassword;
          passInput.type = authState.showPassword ? 'text' : 'password';
          eyeBtn.replaceChildren(createLucideSvg(authState.showPassword ? EyeOff : Eye, 18));
        },
      },
      createLucideSvg(authState.showPassword ? EyeOff : Eye, 18)
    );

    const googleSlot = el('div', { className: 'auth-google-slot', id: 'google-gsi-container' });
    if (!authState.config.googleEnabled || !authState.config.googleClientId) {
      googleSlot.appendChild(
        el('div', { className: 'auth-google-fallback-note' }, 'Login Google siap diaktifkan admin.')
      );
    }

    const authForm = el(
      'form',
      {
        className: 'auth-form',
        onsubmit: async (e) => {
          e.preventDefault();
          authState.errorMsg = '';
          authState.infoMsg = '';
          try {
            const payload = isRegister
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
      isRegister
        ? el('div', { className: 'auth-field' }, el('label', { for: 'auth-name' }, 'Nama lengkap'), nameInput)
        : null,
      el('div', { className: 'auth-field' }, el('label', { for: 'auth-email' }, 'Alamat email'), emailInput),
      el(
        'div',
        { className: 'auth-field' },
        el('label', { for: 'auth-password' }, 'Kata sandi'),
        el('div', { className: 'password-input-wrap' }, passInput, eyeBtn)
      ),
      el(
        'div',
        { className: 'auth-guest-row' },
        el(
          'button',
          {
            type: 'button',
            className: 'auth-link-btn',
            id: 'btn-continue-guest',
            onclick: () => {
              authState.mode = 'guest';
              updateAccountTriggers();
              dialog.close();
            },
          },
          'Lanjut sebagai Tamu (Tanpa Login)'
        )
      ),
      el(
        'button',
        { type: 'submit', className: 'auth-submit-btn', id: 'btn-auth-submit' },
        isRegister ? 'Buat akun' : 'Masuk'
      )
    );

    const card = el(
      'div',
      { className: 'auth-card' },
      authState.errorMsg ? el('div', { className: 'attribution-box badge-danger' }, authState.errorMsg) : null,
      authState.infoMsg ? el('div', { className: 'attribution-box badge-safe' }, authState.infoMsg) : null,
      authForm,
      el('div', { className: 'auth-divider' }, el('span', {}, 'atau')),
      googleSlot
    );

    bodyEl.append(headerBlock, card);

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
            width: 320,
          });
        })
        .catch(() => {
          googleSlot.textContent = 'Google Sign-In sedang tidak terjangkau; silakan masuk dengan email atau Mode Tamu.';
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
    async syncProfile({ checklist }) {
      if (!authState.authenticated) return null;
      const res = await saveUserProfile({ checklist });
      if (res?.user) {
        authState.user = res.user;
      }
      return res;
    },
  };
}
