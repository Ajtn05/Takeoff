import { toastMarkup } from './common';
import { icon } from '../icons';
import { assistanceDialogs } from '../assistance';
import { pairingDialog } from '../../network/pairing';
import { PRACTICE_PAIRING_COPY } from '../pairing-copy';
import { iconControl } from '../buttons';
import { html } from '../markup';
import {
  flightMenu,
  galleryPanel,
  instrumentPanel,
  locationPanel,
  viewPanel,
} from './flight-panels';

const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

function compass(): string {
  // Repeat the ends of the scale so north can pass through the center in either direction.
  const marks = [];
  for (let angle = -75; angle <= 435; angle += 5) {
    const bearing = (angle + 360) % 360;
    const label =
      directions[bearing / 45] ?? (bearing % 15 ? '' : String(bearing).padStart(3, '0'));
    marks.push(
      html`<span class="${bearing % 45 ? '' : 'cardinal'}" style="left:${angle * 4}px"
        >${label}</span
      >`,
    );
  }
  return html`<div class="compass" role="group" aria-label="Aircraft heading">
    <div class="compass-window" aria-hidden="true">
      <div id="compass-tape">${marks.join('')}</div>
    </div>
    <strong id="heading">000°</strong>
  </div>`;
}

function dial(id: 'speed' | 'altitude', label: string, unit: string) {
  const ticks = Array.from(
    { length: 41 },
    (_, i) => `<path d="M60 6v${i % 5 ? 4 : 9}" transform="rotate(${i * 6 - 120} 60 60)"/>`,
  );
  const arc = 'M16.7 85 A50 50 0 1 1 103.3 85';
  return html`<span id="${id}-dial" class="dial">
    <svg class="dial-face" viewBox="0 0 120 110" fill="none" aria-hidden="true">
      <g stroke="currentColor" stroke-width="1.4">${ticks.join('')}</g>
      <path d="${arc}" class="dial-track" />
      <path d="${arc}" id="${id}-scale" class="dial-value" pathLength="100" />
      <path d="M60 2v15" class="dial-pointer" id="${id}-needle" />
    </svg>
    <span class="dial-label">${label}</span>
    <strong id="${id}">0.0</strong>
    <small>${unit}</small>
  </span>`;
}

export function practiceMarkup(): string {
  return html`<main class="simulator" aria-label="Takeoff drone simulator">
    <section
      id="stage"
      class="viewport-stage"
      aria-label="Flight workspace"
      data-layout="observer"
      tabindex="-1"
    >
      <div
        id="observer-view"
        class="observer-view view"
        aria-label="Observer view"
        aria-describedby="fixed-view-hint"
      ></div>
      <div
        id="view-divider"
        class="view-divider"
        role="separator"
        tabindex="0"
        aria-label="Resize observer and camera views"
        aria-orientation="vertical"
        aria-valuemin="25"
        aria-valuemax="75"
        aria-valuenow="62"
        hidden
      >
        <span></span>
      </div>
      <aside id="camera-column" class="camera-column" aria-label="Drone camera">
        <div id="camera-view" class="camera-view view">
          <div id="thirds" class="thirds" hidden></div>
          <div class="camera-crosshair" aria-hidden="true"></div>
          <div class="camera-caption">
            <span id="framing" role="img" aria-label="Subject not framed" title="Subject not framed"
              >${icon('frame')}</span
            >
            <span id="camera-tilt">−12°</span>
          </div>
          <button id="inset-close" aria-label="Close camera inset" title="Close camera inset">
            ${icon('close')}
          </button>
        </div>
      </aside>
    </section>

    <div id="flight-hud" class="flight-hud">
      <header class="hud-bar">
        <div class="hud-left">
          ${iconControl('menu-toggle', 'menu', 'Flight menu', 'data-panel aria-controls="flight-menu" aria-expanded="false"', 'Flight menu', 'hud-button')}
          ${flightMenu()}
          <button
            id="location-toggle"
            class="hud-button"
            data-panel
            aria-expanded="false"
            aria-controls="location-panel"
            aria-label="Location and speed limit"
            aria-describedby="location-name"
            title="Change location and speed limit"
          >
            ${icon('pin')}<span id="location-name">Practice park</span>${icon('expand')}
          </button>
          ${locationPanel()}
        </div>
        ${compass()}
        <div class="hud-right">
          <button
            id="view-toggle"
            class="hud-button"
            data-panel
            aria-controls="view-panel"
            aria-expanded="false"
            aria-label="View settings"
            aria-describedby="view-name"
            title="Camera and view settings"
          >
            ${icon('observer')}<span id="view-name">Follow</span>${icon('expand')}
          </button>
          ${viewPanel()}
          ${iconControl('pause', 'play', 'Start practice', 'aria-pressed="false" aria-keyshortcuts="Space"', 'Start practice · Space', 'hud-button')}
          ${iconControl('simulator-fullscreen', 'fullscreen', 'Fullscreen', 'aria-pressed="false"', 'Fullscreen', 'hud-button')}
        </div>
      </header>
      <div
        id="course-progress"
        class="course-progress"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        hidden
      >
        <div><strong id="course-name"></strong><span id="course-count"></span></div>
        <span id="course-next"></span>
      </div>
      <div class="hud-bottom">
        <section id="flight-panel" class="flight-panel is-glass" aria-label="Flight parameters">
          <button
            id="panel-collapse"
            data-panel
            aria-expanded="false"
            aria-controls="flight-panel-body"
            title="Flight details and camera tilt"
            aria-label="Flight details and camera tilt"
            aria-describedby="speed-dial altitude-dial"
          >
            ${dial('speed', 'Speed', 'm/s')} ${dial('altitude', 'Altitude', 'm')}
            <span class="instrument-toggle">${icon('collapse')}</span>
          </button>
          ${instrumentPanel()}
        </section>
        <div id="flight-console" class="flight-actions" role="group" aria-label="Flight actions">
          <div
            id="flight-status"
            class="flight-status"
            role="status"
            data-paused="true"
            data-mode="grounded"
            aria-describedby="pause-reason"
          >
            <i class="dot"></i><span id="flight-state">On ground</span>
            <span id="pause-reason" class="sr-only">Take off to begin.</span>
          </div>
          <button
            id="takeoff"
            class="flight-action"
            aria-label="Take off"
            aria-keyshortcuts="T"
            disabled
          >
            ${icon('takeoff')}<span>Take off</span><kbd>T</kbd>
          </button>
          <button
            id="land"
            class="flight-action"
            aria-label="Land"
            aria-keyshortcuts="L"
            disabled
            hidden
          >
            ${icon('land')}<span>Land</span><kbd>L</kbd>
          </button>
          <button
            id="resume"
            class="flight-action"
            aria-label="Resume flight"
            aria-keyshortcuts="Space"
            hidden
          >
            ${icon('play')}<span>Resume</span><kbd>Space</kbd>
          </button>
        </div>
        <div class="camera-actions" role="group" aria-label="Camera actions">
          ${iconControl('camera-switch', 'switchCamera', 'Switch to drone camera', 'aria-keyshortcuts="V" aria-pressed="false"', 'Drone camera · V', 'hud-button round')}
          ${iconControl('capture', 'camera', 'Capture photo', 'disabled aria-keyshortcuts="C"', 'Capture photo · C', 'hud-button shutter round')}
          <button
            id="gallery-toggle"
            class="hud-button round"
            data-panel
            aria-label="Photo gallery"
            data-tooltip="Photo gallery"
            aria-controls="gallery-panel"
            aria-expanded="false"
          >
            ${icon('gallery')}<span id="photo-count"></span>
          </button>
          ${galleryPanel()}
        </div>
      </div>
      <a
        id="osm-credit"
        hidden
        href="https://www.openstreetmap.org/copyright"
        target="_blank"
        rel="noopener noreferrer"
        >© OpenStreetMap contributors</a
      >
    </div>
    <button
      id="show-hud"
      class="hud-button"
      aria-label="Show flight controls"
      aria-keyshortcuts="H"
      hidden
    >
      ${icon('observer')}<span>Show controls</span><kbd>H</kbd>
    </button>
    <section
      id="collision-prompt"
      class="collision-prompt"
      role="alertdialog"
      aria-modal="false"
      aria-labelledby="collision-title"
      aria-describedby="collision-details"
      hidden
    >
      <div class="collision-heading">
        ${icon('warning')}
        <h2 id="collision-title">Collision</h2>
      </div>
      <p id="collision-details"></p>
      <button id="collision-reset" class="button">${icon('reset')}<span>Reset flight</span></button>
    </section>

    ${toastMarkup()} ${pairingDialog(PRACTICE_PAIRING_COPY)} ${assistanceDialogs()}
  </main>`;
}
