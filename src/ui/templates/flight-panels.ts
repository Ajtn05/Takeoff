import { PRACTICE_MAP } from '../../maps/core';
import { icon, type IconName } from '../icons';
import { VIEW_LAYOUTS } from '../layouts';
import { html } from '../markup';
import { controlSourceSelector, takeoffWordmark } from './common';

function panelHeader(title: string) {
  return html`<header class="panel-title">
    <h2>${title}</h2>
    <button type="button" data-dismiss aria-label="Close ${title.toLowerCase()}">
      ${icon('close')}
    </button>
  </header>`;
}

function toggle(id: string, name: IconName, label: string, attributes = '') {
  return html`<button id="${id}" class="toggle-row" aria-pressed="false" ${attributes}>
    ${icon(name)}<span>${label}</span><i aria-hidden="true"></i>
  </button>`;
}

export const flightMenu = () =>
  html` <section id="flight-menu" class="hud-panel" aria-label="Flight menu" hidden>
    <header class="panel-title">
      ${takeoffWordmark()}
      <button type="button" data-dismiss aria-label="Close flight menu">${icon('close')}</button>
    </header>
    <div class="panel-group">
      <button
        id="drone-parameters"
        class="panel-row"
        aria-label="Drone parameters"
        aria-haspopup="dialog"
        aria-controls="drone-dialog"
      >
        ${icon('drone')}<span>Drone parameters<small id="aircraft-name"></small></span
        >${icon('tune')}
      </button>
      <label class="panel-row source-control">
        ${icon('keyboard')}<span>Controls</span>${controlSourceSelector()}
      </label>
      <button id="pair" class="panel-row" aria-haspopup="dialog" aria-controls="pair-dialog">
        ${icon('phone')}<span>Pair phone</span>
      </button>
      <button
        id="guide"
        class="panel-row"
        aria-label="Guide"
        aria-haspopup="dialog"
        aria-controls="guide-dialog"
      >
        ${icon('guide')}<span>Guide &amp; controls</span><kbd>?</kbd>
      </button>
    </div>
    <div class="panel-group">
      <button class="panel-row" id="hide-hud" aria-keyshortcuts="H">
        ${icon('hide')}<span>Hide instruments &amp; controls</span><kbd>H</kbd>
      </button>
      <button class="panel-row" id="reset" data-dismiss>
        ${icon('reset')}<span>Reset flight</span>
      </button>
      <a class="panel-row" href="/game" aria-label="Play game">
        ${icon('play')}<span>Flight Rush</span>${icon('arrow')}
      </a>
    </div>
    <footer class="session-info">
      <span id="connection-status">Starting session…</span
      ><span id="performance">60 Hz simulation</span>
    </footer>
  </section>`;

export const locationPanel = () =>
  html` <section id="location-panel" class="hud-panel" aria-label="Practice location" hidden>
    ${panelHeader('Location')}
    <div class="panel-group">
      <label class="panel-field"
        >Map
        <select id="map" aria-label="Choose a map">
          <option value="park">Practice park</option>
          <option value="rally">Rally circuit · Tracking</option>
          <option value="silverstone">Silverstone · Formula One</option>
          <option value="ateneo">Ateneo de Manila · Loyola Heights</option>
        </select>
      </label>
      <label id="spot-control" class="panel-field">
        <span id="spot-label">Route</span>
        <select id="photo-spot" aria-label="Choose a practice route"></select>
      </label>
      <label class="panel-row">
        ${icon('speed')}<span>Speed limit</span
        ><select id="flight-speed" aria-label="Flight speed limit"></select>
      </label>
    </div>
    <div class="panel-group time-group">
      <button id="time-clock-sync" class="toggle-row" type="button" aria-pressed="true">
        ${icon('clock')}<span>Sync to clock</span><i aria-hidden="true"></i>
      </button>
      <div class="panel-field time-control">
        <label for="time-of-day">
          <span>Time of day</span>
          <span class="time-readout">
            <strong id="time-display">12:00</strong>
            <small id="time-phase">Midday</small>
          </span>
        </label>
        <input
          id="time-of-day"
          type="range"
          min="0"
          max="1439"
          step="1"
          value="720"
          aria-label="Time of day"
        />
      </div>
      <div class="time-presets" role="group" aria-label="Time of day presets">
        <button
          type="button"
          class="time-preset"
          data-time-preset="dawn"
          data-hours="6"
          aria-pressed="false"
        >
          Dawn
        </button>
        <button
          type="button"
          class="time-preset"
          data-time-preset="noon"
          data-hours="12"
          aria-pressed="false"
        >
          Noon
        </button>
        <button
          type="button"
          class="time-preset"
          data-time-preset="sunset"
          data-hours="18"
          aria-pressed="false"
        >
          Sunset
        </button>
        <button
          type="button"
          class="time-preset"
          data-time-preset="night"
          data-hours="22"
          aria-pressed="false"
        >
          Night
        </button>
      </div>
    </div>
    <div class="panel-group location-info">
      <span id="map-boundary">240 × 240 m · ${PRACTICE_MAP.bounds.ceiling} m ceiling</span>
      <p id="map-tip"></p>
      <p id="map-credit" class="map-credit" hidden>
        1:1 meter scale · 30 m elevation data, smoothed · building details and satellite tree
        placement estimated. Map ©
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
          >OpenStreetMap contributors</a
        >
        · <a href="/data/ateneo-campus.json" download>Campus data (ODbL)</a> ·
        <a href="/data/ateneo-surroundings.json" download>Surroundings (ODbL)</a> · elevation
        courtesy of USGS via
        <a
          href="https://registry.opendata.aws/terrain-tiles/"
          target="_blank"
          rel="noopener noreferrer"
          >Mapzen/AWS</a
        >
        · <a href="/data/ateneo-elevation.json" download>Elevation data</a> ·
        <a
          href="https://commons.wikimedia.org/wiki/Category:Buildings_of_Ateneo_de_Manila_University"
          target="_blank"
          rel="noopener noreferrer"
          >Building photo references</a
        >
      </p>
      <p id="silverstone-credit" class="map-credit" hidden>
        Approximate GP layout · 5.891 km modeled lap · illustrative scenery and car speeds. Based on
        <a
          href="https://www.silverstone.co.uk/sites/default/files/pdf/British%20Grand%20Prix%202025%20Map.pdf"
          target="_blank"
          rel="noopener noreferrer"
          >Silverstone’s circuit map</a
        >
        and
        <a
          href="https://www.fia.com/system/files/decision-document/2025_silverstone_event_-_circuit_map_-_silverstone_2025.pdf"
          target="_blank"
          rel="noopener noreferrer"
          >FIA circuit length</a
        >.
      </p>
    </div>
  </section>`;

export const viewPanel = () =>
  html` <section id="view-panel" class="hud-panel" aria-label="View settings" hidden>
    ${panelHeader('View settings')}
    <div class="panel-group">
      <div class="panel-field observer-tools">
        <label for="observer-mode">Observer camera</label>
        <div class="observer-select">
          <select id="observer-mode">
            <option value="follow">Follow drone</option>
            <option value="fixed">Fixed view</option>
            <option value="closeup">Aircraft close-up</option>
            <option value="overview">Map overview</option>
          </select>
          <button id="observer-reset" class="tool-button" aria-label="Reset follow view">
            ${icon('reset')}
          </button>
        </div>
        <p id="fixed-view-hint" class="field-hint"></p>
      </div>
      <div class="layout-presets" role="group" aria-label="View layout">
        ${VIEW_LAYOUTS.map(
          ({ id, label, icon: name }) =>
            html` <button class="layout-option" data-layout-option="${id}" aria-pressed="false">
              ${icon(name)}<span>${label}</span>
            </button>`,
        ).join('')}
      </div>
      <div id="split-controls" hidden>
        <button id="split-reset" class="panel-row">
          ${icon('equalize')}<span>Equalize views</span><small id="split-value"></small>
        </button>
      </div>
    </div>
    <div class="panel-group">
      ${toggle('aids', 'aids', 'Observer aids')} ${toggle('grid', 'grid', 'Thirds grid')}
      ${toggle('trees', 'tree', 'Campus trees', 'hidden')}
      ${toggle('quality', 'quality', 'Low graphics')}
      <button id="workspace-reset" class="panel-row">
        ${icon('reset')}<span>Reset workspace</span>
      </button>
    </div>
    <p class="camera-spec"></p>
  </section>`;

export const galleryPanel = () =>
  html` <section
    id="gallery-panel"
    class="hud-panel photo-library"
    aria-label="Photo gallery"
    hidden
  >
    ${panelHeader('Photo gallery')}
    <div id="photos">
      <div class="empty-photos">
        ${icon('camera')}
        <p>Use the shutter during flight to take a photo.</p>
      </div>
    </div>
    <p class="gallery-hint">
      Select a photo to download it. The last six shots stay here until you leave.
    </p>
  </section>`;

export const instrumentPanel = () =>
  html` <section id="flight-panel-body" class="hud-panel" aria-label="Flight details" hidden>
    ${panelHeader('Flight details')}
    <div class="panel-group">
      <div class="panel-row">
        <span>Vertical speed</span><strong><span id="vertical-speed">+0.0</span> m/s</strong>
      </div>
      <div class="panel-row">
        <span>Distance from launch</span><strong><span id="home-distance">0</span> m</strong>
      </div>
      <div class="panel-field gimbal-control">
        <label for="gimbal"
          ><span id="gimbal-label">Camera tilt</span> <strong id="gimbal-value">−12°</strong></label
        >
        <input
          id="gimbal"
          type="range"
          min="-90"
          max="20"
          value="-12"
          aria-label="Camera gimbal angle"
        />
        <span id="gimbal-hint" class="field-hint">Use R and F to tilt the camera.</span>
      </div>
    </div>
    <div class="panel-group">
      ${toggle('panel-glass', 'contrast', 'Transparent instrument panel')}
    </div>
  </section>`;
