import { elementLookup } from './dom';

export function bindFlightHud(
  root: HTMLElement,
  options: { switchCamera: () => void; showAids: (visible: boolean) => void },
) {
  const getElement = elementLookup(root);
  const stage = getElement('stage');
  const hud = getElement('flight-hud');
  const restore = getElement('show-hud');
  let open: { panel: HTMLElement; button: HTMLButtonElement } | undefined;
  const closePanel = (restoreFocus = false) => {
    if (!open) return;
    const { button, panel } = open;
    open = undefined;
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (restoreFocus) button.focus({ preventScroll: true });
  };
  for (const button of hud.querySelectorAll<HTMLButtonElement>('[data-panel]')) {
    const panel = getElement(button.getAttribute('aria-controls')!);
    button.onclick = (event) => {
      const wasOpen = !panel.hidden;
      closePanel();
      if (wasOpen) {
        if (event.detail) stage.focus({ preventScroll: true });
        return;
      }
      open = { button, panel };
      button.setAttribute('aria-expanded', 'true');
      panel.hidden = false;
      panel.scrollTop = 0;
    };
  }
  const dismissOutside = (event: Event) => {
    if (!open || !(event.target instanceof Node)) return;
    if (!open.panel.contains(event.target) && !open.button.contains(event.target)) closePanel();
  };
  root.addEventListener('pointerdown', dismissOutside, true);
  root.addEventListener('focusin', dismissOutside);
  hud.addEventListener(
    'click',
    (event) => {
      if (!(event.target instanceof Element)) return;
      // The menu trigger is the visible focus target when Escape closes a dialog.
      if (event.target.closest('[aria-haspopup="dialog"]')) closePanel(true);
      else if (event.target.closest('[data-dismiss]')) {
        closePanel(!event.detail);
        if (event.detail) stage.focus({ preventScroll: true });
      }
    },
    true,
  );

  // Pointer use should give Space back to the pilot. Keyboard users retain native button behavior.
  root.addEventListener('click', (event) => {
    if (
      event.detail &&
      event.target instanceof Element &&
      event.target.closest(
        '.flight-actions button, dialog:not([open]) button, #pause, #camera-switch, #capture, #simulator-fullscreen, #inset-close',
      )
    ) {
      stage.focus({ preventScroll: true });
    }
  });

  let restoreTimer: ReturnType<typeof setTimeout> | undefined;
  const revealButton = () => {
    if (!hud.hidden) return;
    restore.classList.add('is-visible');
    clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => restore.classList.remove('is-visible'), 2000);
  };
  const setHidden = (hidden: boolean) => {
    if (hud.hidden === hidden) return;
    closePanel();
    hud.hidden = hidden;
    restore.hidden = !hidden;
    root.classList.toggle('hud-hidden', hidden);
    options.showAids(!hidden);
    stage.focus({ preventScroll: true });
    if (hidden) revealButton();
  };
  getElement('hide-hud').onclick = () => setHidden(true);
  restore.onclick = () => setHidden(false);
  root.addEventListener('pointermove', revealButton, { passive: true });
  root.addEventListener('pointerdown', revealButton, { passive: true });

  document.addEventListener('keydown', (event) => {
    if (
      event.defaultPrevented ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey ||
      root.querySelector('dialog[open]')
    )
      return;
    if (event.key === 'Escape' && (open || hud.hidden)) {
      event.preventDefault();
      closePanel(true);
      setHidden(false);
      return;
    }
    if (
      event.repeat ||
      (event.target instanceof Element && event.target.closest('input, select, textarea'))
    )
      return;
    if (event.code === 'KeyH') setHidden(!hud.hidden);
    else if (event.code === 'KeyV') options.switchCamera();
    else if (event.key === '?') {
      setHidden(false);
      getElement('guide').click();
      getElement('guide-tab-controls').click();
    }
  });
  return {
    show: () => setHidden(false),
    closePanel,
  };
}
