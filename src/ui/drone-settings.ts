import { elementLookup } from './dom';
import {
  DRONE_PRESETS,
  FLIGHT_PARAMETERS,
  displayParameter,
  storeParameter,
  selectedAircraft,
  tunedAircraft,
  type FlightParameter,
  type DroneSettings,
} from '../flight/profiles';

const FPV_FIELDS: Partial<Record<FlightParameter, { label: string; hint: string }>> = {
  acceleration: {
    label: 'Maximum upward acceleration',
    hint: 'Extra lift at full throttle with the aircraft level.',
  },
  braking: {
    label: 'Auto-landing braking',
    hint: 'How quickly the drone comes to a stop after you press Land.',
  },
  yawRate: {
    label: 'Yaw rate',
    hint: 'How fast the drone rotates around its own yaw axis.',
  },
};

export interface DroneSettingsOptions {
  settings: () => DroneSettings;
  pause: (reason: string) => void;
  apply: (settings: DroneSettings) => Promise<void>;
}

export function bindDroneSettings(root: HTMLElement, options: DroneSettingsOptions): void {
  const getElement = elementLookup(root);
  const drone = getElement<HTMLDialogElement>('drone-dialog');
  let draft = { ...options.settings().profile };
  let aircraft = selectedAircraft(options.settings());
  const presetSelect = getElement<HTMLSelectElement>('drone-preset');
  const describe = () => {
    const preset = DRONE_PRESETS.find((item) => item.id === presetSelect.value);
    getElement('preset-description').textContent =
      preset?.description ?? `Custom flight and camera settings for the ${aircraft.name}.`;
    presetSelect.querySelector<HTMLOptionElement>('option[value="custom"]')!.textContent =
      aircraft.aircraftType === 'helicopter'
        ? 'Custom helicopter'
        : aircraft.aircraftType === 'fpv'
          ? 'Custom FPV quad'
          : 'Custom';
    const source = getElement<HTMLAnchorElement>('preset-source');
    source.hidden = !preset?.source;
    if (preset?.source) source.href = preset.source;
    else source.removeAttribute('href');
  };
  const render = () => {
    const fpv = aircraft.aircraftType === 'fpv';
    for (const field of FLIGHT_PARAMETERS) {
      const { label, hint } = (fpv && FPV_FIELDS[field.key]) || field;
      const value = String(Number(displayParameter(field.key, draft[field.key]).toFixed(2)));
      const number = getElement<HTMLInputElement>(`parameter-${field.key}`);
      const range = getElement<HTMLInputElement>(`range-${field.key}`);
      number.value = range.value = value;
      number.setAttribute('aria-label', label);
      range.setAttribute('aria-label', `${label} slider`);
      getElement(`label-${field.key}`).textContent = label;
      getElement(`hint-${field.key}`).textContent = hint;
      number.closest<HTMLElement>('.parameter-field')!.hidden = fpv && field.key === 'gimbalRate';
    }
    presetSelect.value = tunedAircraft(aircraft, draft).presetId;
    describe();
  };
  getElement('drone-parameters').onclick = () => {
    options.pause('Apply or cancel your changes before resuming.');
    draft = { ...options.settings().profile };
    aircraft = selectedAircraft(options.settings());
    render();
    drone.showModal();
  };
  getElement('close-drone').onclick = getElement('cancel-drone').onclick = () => drone.close();
  presetSelect.onchange = () => {
    const preset = DRONE_PRESETS.find((item) => item.id === presetSelect.value);
    if (preset) {
      draft = { ...preset.profile };
      aircraft = preset;
      render();
    } else describe();
  };
  const readDraft = () => {
    for (const field of FLIGHT_PARAMETERS)
      draft[field.key] = storeParameter(
        field.key,
        getElement<HTMLInputElement>(`parameter-${field.key}`).valueAsNumber,
      );
    presetSelect.value = tunedAircraft(aircraft, draft).presetId;
    describe();
  };
  for (const field of FLIGHT_PARAMETERS) {
    const range = getElement<HTMLInputElement>(`range-${field.key}`);
    const number = getElement<HTMLInputElement>(`parameter-${field.key}`);
    range.oninput = () => {
      number.value = range.value;
      readDraft();
    };
    number.oninput = () => {
      if (number.validity.valid) range.value = number.value;
      readDraft();
    };
  }
  getElement('drone-defaults').onclick = () => {
    draft = { ...DRONE_PRESETS[0].profile };
    aircraft = DRONE_PRESETS[0];
    render();
  };
  const form = getElement<HTMLFormElement>('drone-form');
  const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  const close = getElement<HTMLButtonElement>('close-drone');
  const cancel = getElement<HTMLButtonElement>('cancel-drone');
  drone.addEventListener('cancel', (event) => {
    if (submit.disabled) event.preventDefault();
  });
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled || !form.reportValidity()) return;
    readDraft();
    submit.disabled = close.disabled = cancel.disabled = true;
    try {
      await options.apply(tunedAircraft(aircraft, { ...draft }));
      drone.close();
    } catch {
      getElement('preset-description').textContent = 'Aircraft could not be loaded. Try again.';
    } finally {
      submit.disabled = close.disabled = cancel.disabled = false;
    }
  };
}
