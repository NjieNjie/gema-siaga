import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide';
import { createLucideSvg, el } from './dom.js';

/**
 * Auto-sliding widescreen poster carousel for educational disaster preparedness & live MAGMA updates.
 * Inspired by smooth portal banner showcases, styled in Kementerian ESDM Yellow / Black / White.
 */
export function createPosterCarousel(containerEl, { intervalMs = 5200 } = {}) {
  if (!containerEl) {
    return { updateSlides() {}, setExternalPause() {}, destroy() {} };
  }

  let slidesData = [];
  let currentIndex = 0;
  let timerId = null;
  let isHovered = false;
  let isExternalPaused = false;
  let pointerStart = null;

  const trackEl = el('div', { className: 'poster-carousel-track' });
  const viewportEl = el('div', { className: 'poster-carousel-viewport' }, trackEl);
  const dotsEl = el('div', { className: 'poster-dots', role: 'tablist', 'aria-label': 'Pilih poster sorotan' });
  const progressBarEl = el('div', { className: 'poster-progress-bar' });
  const progressWrapEl = el('div', { className: 'poster-progress-wrap', 'aria-hidden': 'true' }, progressBarEl);

  const prevBtn = el(
    'button',
    {
      type: 'button',
      className: 'poster-nav-btn is-prev',
      'aria-label': 'Poster sebelumnya',
      onclick: () => goTo(currentIndex - 1),
    },
    createLucideSvg(ChevronLeft, 20)
  );

  const nextBtn = el(
    'button',
    {
      type: 'button',
      className: 'poster-nav-btn is-next',
      'aria-label': 'Poster berikutnya',
      onclick: () => goTo(currentIndex + 1),
    },
    createLucideSvg(ChevronRight, 20)
  );

  containerEl.replaceChildren(viewportEl, prevBtn, nextBtn, dotsEl, progressWrapEl);

  const isPausedNow = () => isHovered || isExternalPaused;

  function restartProgressAnimation() {
    progressBarEl.style.transition = 'none';
    progressBarEl.style.transform = 'scaleX(0)';
    // Trigger reflow to restart smooth linear timer progress bar
    void progressBarEl.offsetWidth;
    if (!isPausedNow() && slidesData.length > 1) {
      progressBarEl.style.transition = `transform ${intervalMs}ms linear`;
      progressBarEl.style.transform = 'scaleX(1)';
    }
  }

  function applyPosition() {
    trackEl.style.transform = `translate3d(-${currentIndex * 100}%, 0, 0)`;

    const dotButtons = dotsEl.querySelectorAll('.poster-dot');
    dotButtons.forEach((btn, idx) => {
      const active = idx === currentIndex;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const slideNodes = trackEl.querySelectorAll('.poster-slide');
    slideNodes.forEach((node, idx) => {
      node.setAttribute('aria-hidden', String(idx !== currentIndex));
    });

    restartProgressAnimation();
  }

  function startTimer() {
    stopTimer();
    if (isPausedNow() || slidesData.length <= 1) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    timerId = setInterval(() => {
      if (!document.hidden && !isPausedNow()) {
        currentIndex = (currentIndex + 1) % slidesData.length;
        applyPosition();
      }
    }, intervalMs);
    restartProgressAnimation();
  }

  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function goTo(targetIdx) {
    if (slidesData.length === 0) return;
    currentIndex = ((targetIdx % slidesData.length) + slidesData.length) % slidesData.length;
    applyPosition();
    startTimer();
  }

  const pauseHover = () => {
    isHovered = true;
    stopTimer();
    progressBarEl.style.transition = 'none';
  };
  const resumeHover = () => {
    isHovered = false;
    startTimer();
  };

  containerEl.addEventListener('mouseenter', pauseHover);
  containerEl.addEventListener('mouseleave', resumeHover);
  containerEl.addEventListener('focusin', pauseHover);
  containerEl.addEventListener('focusout', resumeHover);

  containerEl.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') goTo(currentIndex - 1);
    if (e.key === 'ArrowRight') goTo(currentIndex + 1);
  });

  viewportEl.addEventListener('pointerdown', (e) => {
    pointerStart = { x: e.clientX, y: e.clientY };
  });
  viewportEl.addEventListener('pointerup', (e) => {
    if (!pointerStart) return;
    const dx = e.clientX - pointerStart.x;
    pointerStart = null;
    if (Math.abs(dx) > 40) {
      goTo(dx < 0 ? currentIndex + 1 : currentIndex - 1);
    }
  });

  function triggerSlideOpen(slide) {
    if (typeof slide.onOpenPoster === 'function') {
      slide.onOpenPoster(slide);
    } else if (typeof slide.onCta === 'function') {
      slide.onCta();
    }
  }

  function buildSlideNode(slide, idx) {
    const img = el('img', {
      src: slide.imageUrl || '/posters/poster-multibencana.jpg',
      alt: slide.alt || slide.title,
      className: 'poster-slide-img',
      loading: idx === 0 ? 'eager' : 'lazy',
    });
    img.addEventListener('error', () => {
      if (slide.fallbackImage && img.src !== new URL(slide.fallbackImage, window.location.origin).href) {
        img.src = slide.fallbackImage;
      }
    });

    const ctaBtn = slide.ctaLabel
      ? el(
          'button',
          {
            type: 'button',
            className: 'btn btn-primary btn-sm poster-cta-btn',
            onclick: (e) => {
              e.stopPropagation();
              if (typeof slide.onCta === 'function') slide.onCta();
            },
          },
          slide.ctaLabel
        )
      : null;

    const expandPill = el(
      'span',
      { className: 'poster-expand-pill', 'aria-hidden': 'true' },
      createLucideSvg(Maximize2, 13),
      el('span', {}, 'Lihat Poster')
    );

    let slideDownX = 0;
    return el(
      'article',
      {
        className: 'poster-slide',
        role: 'button',
        tabindex: '0',
        'aria-hidden': String(idx !== currentIndex),
        'aria-label': `Lihat poster lengkap: ${slide.title}`,
        onpointerdown: (e) => {
          slideDownX = e.clientX;
        },
        onclick: (e) => {
          if (Math.abs(e.clientX - slideDownX) > 12) return;
          triggerSlideOpen(slide);
        },
        onkeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            triggerSlideOpen(slide);
          }
        },
      },
      img,
      el('div', { className: 'poster-slide-scrim' }),
      expandPill,
      el(
        'div',
        { className: 'poster-slide-content' },
        slide.badge ? el('span', { className: 'poster-badge' }, slide.badge) : null,
        el('h3', { className: 'poster-slide-title' }, slide.title),
        slide.subtitle ? el('p', { className: 'poster-slide-sub' }, slide.subtitle) : null,
        ctaBtn
      )
    );
  }

  function updateSlides(nextSlides = []) {
    const prevSignature = slidesData.map((s) => `${s.id}:${s.title}:${s.imageUrl}`).join('|');
    const nextSignature = nextSlides.map((s) => `${s.id}:${s.title}:${s.imageUrl}`).join('|');
    slidesData = Array.isArray(nextSlides) ? nextSlides : [];

    if (currentIndex >= slidesData.length) {
      currentIndex = 0;
    }

    if (prevSignature === nextSignature && trackEl.children.length === slidesData.length) {
      return;
    }

    trackEl.replaceChildren(...slidesData.map((s, idx) => buildSlideNode(s, idx)));
    dotsEl.replaceChildren(
      ...slidesData.map((s, idx) =>
        el('button', {
          type: 'button',
          role: 'tab',
          className: `poster-dot${idx === currentIndex ? ' is-active' : ''}`,
          'aria-selected': String(idx === currentIndex),
          'aria-label': `Lihat poster ${idx + 1}: ${s.badge || s.title}`,
          onclick: () => goTo(idx),
        })
      )
    );

    const hasMultiple = slidesData.length > 1;
    prevBtn.hidden = !hasMultiple;
    nextBtn.hidden = !hasMultiple;
    dotsEl.hidden = !hasMultiple;
    progressWrapEl.hidden = !hasMultiple;

    applyPosition();
    if (!timerId && hasMultiple) {
      startTimer();
    }
  }

  return {
    updateSlides,
    goTo,
    setExternalPause(paused) {
      isExternalPaused = Boolean(paused);
      if (isExternalPaused) {
        stopTimer();
        progressBarEl.style.transition = 'none';
      } else {
        startTimer();
      }
    },
    destroy() {
      stopTimer();
    },
  };
}
