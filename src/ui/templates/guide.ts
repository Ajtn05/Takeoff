import { icon } from '../icons';
import { VIEW_LAYOUTS } from '../layouts';
import { html } from '../markup';

export const guideDialog = () =>
  html` <dialog id="guide-dialog" class="station-dialog guide-dialog" aria-labelledby="guide-title">
    <header class="dialog-header">
      <div>
        <span class="dialog-eyebrow">TAKEOFF</span>
        <h2 id="guide-title">Guide</h2>
      </div>
      <button id="close-guide" class="icon-button" aria-label="Close guide">×</button>
    </header>
    <div class="guide-body">
      <div class="guide-tabs" role="tablist" aria-label="Guide topics">
        ${[
          ['startup', 'Startup'],
          ['controls', 'Controls'],
          ['connection', 'Connection'],
          ['layout', 'Layout'],
        ]
          .map(
            ([id, label], index) =>
              `<button id="guide-tab-${id}" role="tab" aria-controls="guide-${id}" aria-selected="${index === 0}" tabindex="${index === 0 ? 0 : -1}">${label}</button>`,
          )
          .join('')}
      </div>
      <div id="guide-content" class="guide-content">
        <section
          id="guide-startup"
          role="tabpanel"
          aria-labelledby="guide-tab-startup"
          tabindex="0"
        >
          <h3>Your first flight</h3>
          <p>
            Practice opens with the observer following your drone. To fly right away, close the
            guide and press <kbd>T</kbd>. For a scored run, open ${icon('menu')} Flight menu and
            choose <strong>Flight Rush</strong>.
          </p>
          <ol class="guide-steps">
            <li>
              <strong>Choose a launch.</strong> Open ${icon('pin')} Location at the top left to pick
              a map, route or launch point. Try a 5 m/s speed limit for obstacle courses.
            </li>
            <li>
              <strong>Choose your controls.</strong> Use the keyboard or open ${icon('menu')} Flight
              menu and select <strong>Pair phone</strong>.
            </li>
            <li>
              <strong>Take off.</strong> Select ${icon('takeoff')} to climb to a 3 m hover. Move
              with the arrow keys, climb or descend with <kbd>W</kbd> / <kbd>S</kbd> and turn with
              <kbd>A</kbd> / <kbd>D</kbd>.
            </li>
            <li>
              <strong>Frame a photo.</strong> Press <kbd>V</kbd> for the drone camera. Tilt with
              <kbd>R</kbd> / <kbd>F</kbd> and press <kbd>C</kbd> to capture. Press <kbd>V</kbd>
              again to return to your previous view.
            </li>
            <li>
              <strong>Land.</strong> Fly over a clear spot and press <kbd>L</kbd>. The drone
              descends where it is.
            </li>
          </ol>
          <p class="guide-note">
            Press <kbd>Space</kbd> to pause or resume. Opening the guide, pairing or drone
            parameters pauses the flight. After you close the dialog, select
            <strong>Resume</strong> in the air or <strong>Take off</strong> on the ground. After a
            collision, select <strong>Reset flight</strong>.
          </p>
          <h4>Tracking practice</h4>
          <p>
            Choose <strong>Rally circuit · Tracking</strong> in Location. Take off to start the car,
            then climb to 10–20 m and follow it through fast straights and hairpins. Turn with
            <kbd>A</kbd> / <kbd>D</kbd> and tilt with <kbd>R</kbd> / <kbd>F</kbd> to keep it in the
            camera frame. The panel shows the car’s lap and speed, time in frame, and your current
            and best tracking streak. Pausing freezes the car. Reset flight restarts the lap and
            clears the statistics.
          </p>
          <p>
            Choose <strong>Silverstone · Formula One</strong> for the approximate full-size Grand
            Prix circuit. Track the red No. 07 among five cars. Only the red car counts toward your
            framing streak. Select <strong>Tracking helicopter</strong> in Drone parameters for a 90
            m/s aircraft that can keep pace with the car. The speed menu includes 85 m/s to match
            its maximum pace. Silverstone has 1 km of open approach space beyond the circuit on
            every side. Use Map overview to learn the corners, then turn and tilt to frame the car.
            All maps have a 300 m simulator ceiling.
          </p>
          <details>
            <summary>Starting a local server</summary>
            <p>
              With Node.js 22.12 or newer installed, run these commands in the Takeoff project
              folder.
            </p>
            <pre>
npm ci
npm run build
npm start</pre>
            <p>
              Open
              <a href="http://127.0.0.1:8080" target="_blank" rel="noopener noreferrer"
                >127.0.0.1:8080</a
              >. Leave the terminal running. Future sessions only need <code>npm start</code> unless
              you change the app.
            </p>
          </details>
        </section>
        <section
          id="guide-controls"
          role="tabpanel"
          aria-labelledby="guide-tab-controls"
          tabindex="0"
          hidden
        >
          <h3>Flight controls</h3>
          <p>
            Movement follows the drone’s heading. When it faces you, its right appears to your left
            in the observer view. In assisted flight, release movement keys or center the sticks to
            brake into a hover. The table uses the default Mode 2. Follow the phone’s axis labels if
            you select another stick mode.
          </p>
          <p class="guide-note">
            Press <kbd>V</kbd> to switch between the drone camera and your previous view.
            <kbd>H</kbd> hides or restores the instruments and controls. <kbd>?</kbd> opens this
            controls guide. <kbd>Esc</kbd> closes a panel or dialog.
          </p>
          <div class="guide-table-wrap">
            <table class="guide-table">
              <thead>
                <tr>
                  <th>Action</th>
                  <th>Keyboard</th>
                  <th>Phone · Mode 2</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th>Climb / descend</th>
                  <td><kbd>W</kbd> / <kbd>S</kbd></td>
                  <td>Left stick up / down</td>
                </tr>
                <tr>
                  <th>Turn left / right</th>
                  <td><kbd>A</kbd> / <kbd>D</kbd></td>
                  <td>Left stick left / right</td>
                </tr>
                <tr>
                  <th>Forward / backward</th>
                  <td><kbd>↑</kbd> / <kbd>↓</kbd></td>
                  <td>Right stick up / down</td>
                </tr>
                <tr>
                  <th>Move left / right</th>
                  <td><kbd>←</kbd> / <kbd>→</kbd></td>
                  <td>Right stick left / right</td>
                </tr>
                <tr>
                  <th>Camera tilt up / down</th>
                  <td><kbd>R</kbd> / <kbd>F</kbd></td>
                  <td>Hold the Tilt buttons</td>
                </tr>
                <tr>
                  <th>Take off / land</th>
                  <td><kbd>T</kbd> / <kbd>L</kbd></td>
                  <td>Take off / Land</td>
                </tr>
                <tr>
                  <th>Capture photo</th>
                  <td><kbd>C</kbd></td>
                  <td>Shutter button</td>
                </tr>
                <tr>
                  <th>Pause / resume</th>
                  <td><kbd>Space</kbd></td>
                  <td>Pause controls / Enable controls, then Resume game</td>
                </tr>
              </tbody>
            </table>
          </div>
          <h4>FPV Acro controls</h4>
          <p>
            Choose <strong>FPV quad · Acro</strong> in Drone parameters. In Mode 2, the left stick
            controls throttle and yaw, and the right stick controls pitch and roll rates. On the
            keyboard, use <kbd>W</kbd> / <kbd>S</kbd> for throttle, <kbd>A</kbd> / <kbd>D</kbd> for
            yaw, and the arrow keys for pitch and roll.
          </p>
          <p>
            Acro rates respond gently near center and reach 600°/s at full pitch or roll stick.
            Center the stick to stop rotating, then use opposite input to level the quad. Air drag
            slows the quad gradually, so allow room to carry momentum through turns.
          </p>
          <p>
            The throttle curve runs from motor idle through a level hover at center to full power.
            The fixed camera tilts and rolls with the frame. Take off and Land are automatic. During
            brief phone signal gaps, the simulator holds the FPV quad in place until fresh input
            returns.
          </p>
          <p>
            Mode 2 puts Throttle and Yaw on the left and Pitch and Roll on the right. In
            <strong>Stick mode</strong>, choose Mode 1 to swap Throttle and Pitch, or Mode 3 to swap
            the two sticks. Changing modes pauses the controls. Enable them again, then tap Resume
            game on the phone.
          </p>
          <p>
            Click the flight view after using a menu or slider to return focus to the simulator.
            Open ${icon('gallery')} Photo gallery beside the shutter and choose a thumbnail to
            download its 1280 × 720 PNG. Save your favorites before you leave or reload.
          </p>
          <div class="guide-tools">
            <span>${icon('reset')} Reset flight</span><span>${icon('play')} Start / resume</span
            ><span>${icon('pause')} Pause</span><span>${icon('takeoff')} Take off</span
            ><span>${icon('land')} Land</span><span>${icon('camera')} Capture photo</span
            ><span>${icon('phone')} Pair phone</span><span>${icon('tune')} Drone parameters</span>
          </div>
          <p>
            Open ${icon('menu')} Flight menu and select <strong>Drone parameters</strong> to adjust
            speed, turn rate, acceleration, braking and camera response. Choose the trainer, an FPV
            quad, a DJI preset, Tracking helicopter (H125) or Sikorsky S-70 Black Hawk. Applying a
            different aircraft returns you to the launch point. This browser saves your settings.
            For a temporary speed cap, use <strong>Speed limit</strong> in Location.
          </p>
        </section>
        <section
          id="guide-connection"
          role="tabpanel"
          aria-labelledby="guide-tab-connection"
          tabindex="0"
          hidden
        >
          <h3>Connect a phone</h3>
          <p>
            The phone becomes a two-stick controller with Mode 2 as the default. Keep both pages
            open. One phone controls a station at a time.
          </p>
          <ol class="guide-steps">
            <li>
              Open ${icon('menu')} Flight menu, select ${icon('phone')}
              <strong>Pair phone</strong> and choose a connection.
            </li>
            <li>
              Scan the QR code, or copy the complete phone link and open it in the phone browser.
            </li>
            <li>
              Rotate the phone to landscape, choose your Stick mode, center both sticks, and tap
              <strong>Enable controls</strong>.
            </li>
            <li>
              Close the pairing dialog on the laptop. Phone is selected automatically. Tap
              <strong>Take off</strong> on either device.
            </li>
          </ol>
          <h4>Hosted wireless</h4>
          <p>
            Both devices need internet access. The same Wi-Fi, different networks, or mobile data
            work. Choose Wireless in pairing. A USB cable can supply internet through tethering.
            Direct USB control requires a local server.
          </p>
          <h4>Local Wi-Fi</h4>
          <p>
            Put both devices on the same network. Start the local server with
            <code>npm run start:lan</code>, then choose a Wi-Fi address in pairing. Allow the local
            server through the laptop firewall. Guest networks may block connections between
            devices.
          </p>
          <h4>Local Android USB</h4>
          <p>
            Install Android SDK Platform-Tools on the laptop. Enable USB debugging on the phone,
            connect a data cable, and accept the debugging prompt. In pairing, choose USB cable and
            select <strong>Connect USB phone</strong> before opening the link.
          </p>
          <p class="guide-note">
            If controls pause or the connection drops, center the sticks and tap Enable controls
            again. Then take off from the ground, or tap Resume game in the phone's Game paused
            prompt. You can also select Resume on the laptop. Close open laptop dialogs and return
            to its page before resuming. A collision requires Reset flight. Revoke phone & renew
            link pairs a replacement phone. Switching modes or reloading the laptop keeps your phone
            paired. Enable controls again and take off. Restarting the server needs a new link.
          </p>
          <p class="guide-note">
            Brief connection delays center the sticks temporarily. Longer delays pause flight.
            Enabled controls reconnect automatically with centered sticks. Tap Resume game when
            ready. Pause controls cancels recovery. Hidden pages, disconnected sockets, and manual
            pauses require enabling controls again.
          </p>
          <button id="guide-pair" class="button">${icon('phone')}<span>Open pairing</span></button>
        </section>
        <section
          id="guide-layout"
          role="tabpanel"
          aria-labelledby="guide-tab-layout"
          tabindex="0"
          hidden
        >
          <h3>Arrange your workspace</h3>
          <p>
            Open ${icon('observer')} <strong>View settings</strong> at the top right. The observer
            follows your aircraft by default. For a live preview of your photos, choose
            <strong>Camera inset</strong> or press <kbd>V</kbd> for the drone camera alone.
          </p>
          <dl class="guide-layouts">
            ${VIEW_LAYOUTS.map(({ icon: name, label, description }) => `<div><dt>${icon(name)} ${label}</dt><dd>${description}</dd></div>`).join('')}
          </dl>
          <h4>Observer cameras</h4>
          <p>
            In <strong>Follow drone</strong>, drag to orbit and scroll to zoom. Your angle and
            distance stay fixed as you move. Select ${icon('reset')} beside Observer camera to
            restore the chase view.
          </p>
          <p>
            In <strong>Fixed view</strong>, you can also Shift-drag or right-drag to pan. On a touch
            screen, use one finger to orbit and two to pan or pinch to zoom. For keyboard control,
            focus the observer and use Alt + arrows to pan, Alt + Shift + arrows to rotate and Alt +
            <kbd>+</kbd> / <kbd>−</kbd> to zoom. Switching back to Fixed view restores your
            viewpoint until you change location or reset the view.
          </p>
          <p>
            Use <strong>Aircraft close-up</strong> to orbit the aircraft on the pad or in flight.
            <strong>Map overview</strong> shows the whole area with north at the top.
          </p>
          <h4>Instruments and display tools</h4>
          <p>
            The compass shows the aircraft’s heading. The gauges show horizontal speed and height
            above the ground directly below you. Select either gauge to see vertical speed, distance
            from launch and camera tilt. You can also change the panel’s transparency here.
          </p>
          <p>
            To clear the view, press <kbd>H</kbd> or choose
            <strong>Hide instruments &amp; controls</strong> in Flight menu. Press
            <kbd>H</kbd> again or move the pointer and select <strong>Show controls</strong> to
            bring them back.
          </p>
          <div class="guide-tools">
            <span>${icon('equalize')} Equalize views</span
            ><span>${icon('reset')} Reset workspace</span
            ><span>${icon('contrast')} Transparent instrument panel</span
            ><span>${icon('collapse')} Flight details</span
            ><span>${icon('aids')} Observer aids</span><span>${icon('grid')} Thirds grid</span
            ><span>${icon('tree')} Campus trees</span><span>${icon('quality')} Low graphics</span
            ><span>${icon('fullscreen')} Fullscreen</span>
          </div>
          <p>
            In View settings, turn on <strong>Observer aids</strong> for training markers or
            <strong>Thirds grid</strong> for framing. Both are off by default.
            <strong>Reset workspace</strong> returns to the full-window follow view. This browser
            saves your layout, divider position and instrument transparency.
            <strong>Fullscreen</strong> hides the browser controls while keeping your layout. Select
            it again or press <kbd>Esc</kbd> to exit.
          </p>
        </section>
      </div>
    </div>
    <footer class="dialog-footer">
      Flight stays paused while you read. Close Guide to return to practice.
    </footer>
  </dialog>`;
