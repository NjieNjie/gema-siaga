import { MessageCircle, Send, Sparkles, X } from 'lucide';
import { sendChatMessage } from './api.js';
import { createLucideSvg, el } from './dom.js';

const STARTER_CHIPS = [
  'Aku ada di Padang, apakah aku aman?',
  'Gempa terbaru hari ini?',
  'Gunung api apa yang Siaga/Awas?',
  'Bagaimana cara evakuasi 20-20-20?',
];

/**
 * Floating assistant widget backed by OpenRouter :free models & Workers AI
 * with animated open/close transitions, typing dots, and client cooldown guard.
 */
export function initChatWidget({ getContext }) {
  const root = document.getElementById('chat-widget-root');
  if (!root) return { open() {}, close() {}, setHiddenForFullscreen() {} };

  const chatState = {
    open: false,
    sending: false,
    lastSentAt: 0,
    messages: [
      {
        role: 'assistant',
        content:
          'Halo! Saya Asisten GEMA-SIAGA. Tanya saya tentang gempa terbaru, status gunung api, atau langkah aman evakuasi dengan bahasa sederhana.',
      },
    ],
  };

  let messagesEl = null;
  let inputEl = null;
  let sendBtn = null;
  let panelEl = null;
  let fabBtn = null;

  function formatInlineStrong(line) {
    const parts = String(line).split(/(\*\*[^*]+\*\*)/g);
    return parts.filter(Boolean).map((part) => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        return el('strong', {}, part.slice(2, -2));
      }
      return part;
    });
  }

  function appendMessageNode(msg) {
    const bubble = el('div', {
      className: msg.role === 'user' ? 'chat-bubble chat-bubble-user' : 'chat-bubble chat-bubble-bot',
    });
    const lines = String(msg.content || '').split('\n');
    for (const line of lines) {
      if (!line.trim()) continue;
      bubble.appendChild(el('p', {}, ...formatInlineStrong(line)));
    }
    if (msg.providerNote) {
      bubble.appendChild(el('span', { className: 'chat-bubble-meta' }, msg.providerNote));
    }
    messagesEl.appendChild(bubble);
  }

  function renderMessages() {
    if (!messagesEl) return;
    messagesEl.replaceChildren();
    for (const m of chatState.messages) {
      appendMessageNode(m);
    }
    if (chatState.sending) {
      messagesEl.appendChild(
        el(
          'div',
          { className: 'chat-bubble chat-bubble-bot is-typing', 'aria-label': 'Asisten sedang mengetik' },
          el(
            'div',
            { className: 'chat-typing-dots' },
            el('span', {}),
            el('span', {}),
            el('span', {})
          )
        )
      );
    }
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  async function handleSend(text) {
    const clean = String(text || '').trim();
    if (!clean || chatState.sending) return;

    const now = Date.now();
    if (now - chatState.lastSentAt < 1800) {
      return;
    }
    chatState.lastSentAt = now;

    const history = chatState.messages.slice(-6).map((m) => ({
      role: m.role,
      content: m.content,
    }));

    chatState.messages.push({ role: 'user', content: clean });
    chatState.sending = true;
    if (inputEl) inputEl.value = '';
    if (sendBtn) sendBtn.disabled = true;
    renderMessages();

    try {
      const ctx = typeof getContext === 'function' ? getContext() : {};
      const res = await sendChatMessage({ message: clean, history, context: ctx });
      chatState.messages.push({
        role: 'assistant',
        content: res.reply || 'Maaf, belum ada informasi yang dapat ditampilkan.',
        providerNote: res.groundedSource ? `Sumber: ${res.groundedSource}` : '',
      });
    } catch (err) {
      chatState.messages.push({
        role: 'assistant',
        content: `Maaf, asisten sedang sibuk (${err.message}). Silakan tunggu sebentar lalu coba lagi.`,
      });
    } finally {
      chatState.sending = false;
      if (sendBtn) sendBtn.disabled = false;
      renderMessages();
    }
  }

  function build() {
    root.replaceChildren();

    messagesEl = el('div', { className: 'chat-messages', 'aria-live': 'polite' });

    const chipsWrap = el('div', { className: 'chat-chips' });
    for (const q of STARTER_CHIPS) {
      chipsWrap.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'chat-chip-btn',
            onclick: () => handleSend(q),
          },
          q
        )
      );
    }

    inputEl = el('input', {
      type: 'text',
      className: 'chat-input',
      id: 'chat-input-field',
      placeholder: 'Tanya seputar gempa, tsunami, atau evakuasi...',
      maxlength: '380',
      'aria-label': 'Tulis pertanyaan untuk Asisten GEMA-SIAGA',
    });

    sendBtn = el(
      'button',
      {
        type: 'submit',
        className: 'chat-send-btn',
        id: 'btn-chat-send',
        'aria-label': 'Kirim pesan',
      },
      createLucideSvg(Send, 16)
    );

    const formEl = el(
      'form',
      {
        className: 'chat-input-bar',
        onsubmit: (e) => {
          e.preventDefault();
          handleSend(inputEl.value);
        },
      },
      inputEl,
      sendBtn
    );

    const closeBtn = el(
      'button',
      {
        type: 'button',
        className: 'chat-close-btn',
        id: 'btn-chat-close',
        'aria-label': 'Tutup chat asisten',
        onclick: () => setOpen(false),
      },
      createLucideSvg(X, 18)
    );

    panelEl = el(
      'section',
      {
        className: 'chat-panel',
        id: 'chat-panel',
        'aria-label': 'Asisten Informasi Bencana GEMA-SIAGA',
        'aria-hidden': 'true',
      },
      el(
        'header',
        { className: 'chat-header' },
        el(
          'div',
          { className: 'chat-header-title' },
          el('span', { className: 'chat-header-spark' }, createLucideSvg(Sparkles, 18)),
          el(
            'div',
            {},
            el('strong', {}, 'Asisten GEMA-SIAGA'),
            el('span', {}, 'Info Gempa, Tsunami & Evakuasi')
          )
        ),
        closeBtn
      ),
      messagesEl,
      chipsWrap,
      formEl
    );

    fabBtn = el(
      'button',
      {
        type: 'button',
        className: 'chat-fab',
        id: 'btn-chat-fab',
        'aria-expanded': 'false',
        'aria-controls': 'chat-panel',
        onclick: () => setOpen(!chatState.open),
      },
      createLucideSvg(MessageCircle, 18),
      el('span', {}, 'Tanya Asisten')
    );

    root.append(panelEl, fabBtn);
    renderMessages();
  }

  function setOpen(nextOpen) {
    chatState.open = Boolean(nextOpen);
    if (panelEl) {
      panelEl.classList.toggle('is-open', chatState.open);
      panelEl.setAttribute('aria-hidden', String(!chatState.open));
    }
    if (fabBtn) {
      fabBtn.setAttribute('aria-expanded', String(chatState.open));
      fabBtn.classList.toggle('is-hidden', chatState.open);
    }
    if (chatState.open && inputEl) {
      setTimeout(() => inputEl.focus(), 140);
    }
  }

  build();

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!chatState.open),
    setHiddenForFullscreen(isFs) {
      root.hidden = Boolean(isFs);
    },
  };
}
