import { elementLookup } from './dom';
import { VIEW_LAYOUTS, type ViewLayout } from './layouts';
import { readPreference, savePreference } from './storage';

type WorkspaceSettings = {
  layout: ViewLayout;
  split: number;
  stackedSplit: number;
  glass: boolean;
};

const storageKey = 'trainer-workspace-v1';
const defaults: WorkspaceSettings = {
  layout: 'observer',
  split: 62,
  stackedSplit: 50,
  glass: true,
};
const layouts = VIEW_LAYOUTS.map((layout) => layout.id);
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

function workspaceSettings(): WorkspaceSettings {
  const settings = { ...defaults };
  try {
    const saved = JSON.parse(readPreference(storageKey) ?? '{}') as Partial<WorkspaceSettings>;
    // The previous station wrote its default split even when the pilot never chose it.
    const legacyDefault =
      'collapsed' in saved &&
      saved.layout === 'split' &&
      saved.split === defaults.split &&
      saved.stackedSplit === defaults.stackedSplit;
    if (!legacyDefault && layouts.includes(saved.layout as ViewLayout))
      settings.layout = saved.layout!;
    for (const key of ['split', 'stackedSplit'] as const) {
      if (typeof saved[key] === 'number' && Number.isFinite(saved[key])) {
        settings[key] = clamp(saved[key], 25, 75);
      }
    }
    if (typeof saved.glass === 'boolean') settings.glass = saved.glass;
  } catch {
    /* Defaults also work when browser storage is unavailable. */
  }
  return settings;
}

export function bindWorkspace(root: HTMLElement) {
  const getElement = elementLookup(root);
  const stage = getElement('stage');
  const divider = getElement('view-divider');
  const settings = workspaceSettings();
  const narrow = matchMedia('(max-width: 760px)');
  const options = root.querySelectorAll<HTMLButtonElement>('[data-layout-option]');
  const switchButton = getElement('camera-switch');
  let previousLayout: ViewLayout = 'observer';
  const save = () => savePreference(storageKey, JSON.stringify(settings));
  const vertical = () =>
    settings.layout === 'stacked' || (settings.layout === 'split' && narrow.matches);
  const ratio = () => (vertical() ? settings.stackedSplit : settings.split);
  const updateRatio = () => {
    const percent = Math.round(ratio());
    if (settings.layout === 'classic') stage.style.removeProperty('--view-split');
    else stage.style.setProperty('--view-split', `${ratio()}%`);
    divider.setAttribute('aria-valuenow', String(percent));
    divider.setAttribute('aria-orientation', vertical() ? 'horizontal' : 'vertical');
    divider.setAttribute(
      'aria-valuetext',
      `Observer ${percent} percent, camera ${100 - percent} percent`,
    );
    getElement('split-value').textContent = `${percent} / ${100 - percent}`;
  };
  const updateViewName = () => {
    const observer = getElement<HTMLSelectElement>('observer-mode');
    const labels: Record<string, string> = {
      follow: 'Follow',
      fixed: 'Fixed',
      closeup: 'Close-up',
      overview: 'Overview',
    };
    getElement('view-name').textContent =
      settings.layout === 'camera' ? 'Camera' : labels[observer.value];
  };
  const apply = () => {
    const { layout, glass } = settings;
    const cameraOnly = layout === 'camera';
    if (!cameraOnly) previousLayout = layout;
    stage.dataset.layout = layout;
    root.dataset.layout = layout;
    options.forEach((button) =>
      button.setAttribute('aria-pressed', String(button.dataset.layoutOption === layout)),
    );
    getElement('flight-panel').classList.toggle('is-glass', glass);
    getElement('panel-glass').setAttribute('aria-pressed', String(glass));
    switchButton.setAttribute('aria-pressed', String(cameraOnly));
    switchButton.setAttribute(
      'aria-label',
      cameraOnly ? 'Return to observer' : 'Switch to drone camera',
    );
    switchButton.dataset.tooltip = cameraOnly ? 'Return to observer · V' : 'Drone camera · V';
    divider.hidden = getElement('split-controls').hidden =
      layout !== 'split' && layout !== 'stacked';
    updateViewName();
    updateRatio();
  };
  const selectLayout = (layout: ViewLayout) => {
    settings.layout = layout;
    apply();
    save();
  };
  options.forEach((button) => {
    button.onclick = () => selectLayout(button.dataset.layoutOption as ViewLayout);
  });
  const switchCamera = () => selectLayout(settings.layout === 'camera' ? previousLayout : 'camera');
  switchButton.onclick = switchCamera;
  getElement('inset-close').onclick = () => selectLayout('observer');
  getElement('panel-glass').onclick = () => {
    settings.glass = !settings.glass;
    apply();
    save();
  };
  getElement('workspace-reset').onclick = () => {
    Object.assign(settings, defaults);
    apply();
    save();
  };
  getElement('split-reset').onclick = () => {
    if (vertical()) settings.stackedSplit = 50;
    else settings.split = 50;
    updateRatio();
    save();
  };
  const setRatio = (value: number) => {
    if (vertical()) settings.stackedSplit = clamp(value, 25, 75);
    else settings.split = clamp(value, 25, 75);
    updateRatio();
  };
  let resizing: number | undefined;
  const resize = (event: PointerEvent) => {
    const rect = stage.getBoundingClientRect();
    setRatio(
      vertical()
        ? ((event.clientY - rect.top) / rect.height) * 100
        : ((event.clientX - rect.left) / rect.width) * 100,
    );
  };
  divider.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizing = event.pointerId;
    divider.setPointerCapture(event.pointerId);
    root.classList.add('is-resizing');
    resize(event);
  };
  divider.onpointermove = (event) => {
    if (event.pointerId === resizing) resize(event);
  };
  const finishResize = (event: PointerEvent) => {
    if (event.pointerId !== resizing) return;
    resizing = undefined;
    root.classList.remove('is-resizing');
    save();
  };
  divider.onpointerup = finishResize;
  divider.onpointercancel = finishResize;
  divider.onlostpointercapture = finishResize;
  divider.onkeydown = (event) => {
    const decrease = vertical() ? 'ArrowUp' : 'ArrowLeft';
    const increase = vertical() ? 'ArrowDown' : 'ArrowRight';
    if (![decrease, increase, 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    setRatio(
      event.key === 'Home'
        ? 25
        : event.key === 'End'
          ? 75
          : ratio() + (event.key === increase ? 2 : -2),
    );
    save();
  };

  narrow.addEventListener('change', updateRatio);
  apply();
  return { updateViewName, switchCamera, showCamera: () => selectLayout('camera') };
}
