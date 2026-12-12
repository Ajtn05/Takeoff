import { elementLookup } from './dom';
import {
  DRONE_PRESETS,
  FLIGHT_PARAMETERS,
  displayParameter,
  storeParameter,
  selectedAircraft,
  tunedAircraft,
  type DroneSettings,
} from '../flight/profiles';

export interface DroneSettingsOptions {
  settings: () => DroneSettings;
  pause: (reason: string) => void;
  apply: (settings: DroneSettings) => void;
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
      aircraft.aircraftType === 'helicopter' ? 'Custom helicopter' : 'Custom';
    const source = getElement<HTMLAnchorElement>('preset-source');
    source.hidden = !preset?.source;
    if (preset?.source) source.href = preset.source;
    else source.removeAttribute('href');
  };
  const render = () => {
    for (const field of FLIGHT_PARAMETERS) {
      const value = String(Number(displayParameter(field.key, draft[field.key]).toFixed(2)));
      getElement<HTMLInputElement>(`parameter-${field.key}`).value = value;
      getElement<HTMLInputElement>(`range-${field.key}`).value = value;
    }
    presetSelect.value = tunedAircraft(aircraft, draft).presetId;
    describe();
  };
  getElement('drone-parameters').onclick = () => {
    options.pause('Drone parameters open. Apply or cancel, then start practice to resume.');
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
  getElement<HTMLFormElement>('drone-form').onsubmit = (event) => {
    event.preventDefault();
    if (!getElement<HTMLFormElement>('drone-form').reportValidity()) return;
    readDraft();
    options.apply(tunedAircraft(aircraft, { ...draft }));
    drone.close();
  };
}
