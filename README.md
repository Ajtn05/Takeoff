# Takeoff

**Fly the route. Find the shot.**

Takeoff is a browser-based drone simulator that turns your laptop into a flight playground and camera practice station. Made to assist photographers of the Ateneo Resident Students Association (ARSA) in learning how to fly drones for documentation work. Thread a hoop slalom, follow a rally car through a hairpin, or find a new angle on Ateneo's campus. Fly with your keyboard or turn your phone into a two-stick controller, then bring home the shot as a PNG.

[Play Takeoff](https://takeoff-0qrz.onrender.com/) · [Start flying locally](#get-started) · [Explore the maps](#choose-your-next-flight) · [Pair a phone](#pair-an-android-phone) · [Host your own](docs/HOSTING.md)

![Takeoff in the full-window follow view with compass, speed and altitude gauges](docs/images/workspace.png)

## Choose how to fly

Takeoff opens directly into **Practice**. The observer follows your drone across the full browser window. Press **T** to take off, **V** to look through the drone camera and **H** to hide or restore the instruments and controls. Press **?** for the keyboard and phone controls.

For the endless scored course, open the **Flight menu** (☰) at the top left and select **Flight Rush**. The Takeoff logo in that menu or in Flight Rush opens the mode chooser at `/menu`. Choose **Practice tool** there to return to the simulator.

In Flight Rush, take off to begin. The course scrolls automatically while you fly with the same keyboard or phone controls as Practice. Hold forward to go faster; the course follows continued travel at the front of the view. Pull backward to slow down safely. The PACE reading includes your forward/backward movement. Each cycle asks for forward and backward movement, left and right strafing, climb and descent, yaw in both directions, a hover, camera tilt in both directions, and a beacon capture. Complete the requested maneuver and pass through the opening to earn points. The camera gates check tilt and the capture gate lights up when its beacon is in frame.

Earn **2 points per meter**, **100 per gate**, and **50 extra for a centered pass**. Every four consecutive gates raises the multiplier, up to **×5**. You have **three shields**; a missed opening or incomplete maneuver costs one shield and breaks the streak. Ground contact or crossing the corridor’s sides or ceiling ends the run. Every eight gates increases course speed and tightens the openings. Best scores are saved in this browser. **Space** pauses/resumes, **L** (or the phone’s Land button) banks the score and ends the run, and **Restart run** resets the course. Flight Rush uses fixed trainer handling so scores do not depend on your Practice aircraft settings.

## Choose your next flight

Select the **location pin** at the top left. Choose a map, then a route or launch location. You can also set a temporary speed limit here.

| Map                           | What you'll do                                                                                                                                                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Practice park**             | Explore the sculpture plaza, then tackle **Hoop slalom**, **Window gaps**, or **Tight corridor**. Clear numbered gates through turns, altitude changes, and shrinking openings. |
| **Rally circuit**             | Follow a moving rally car around a gravel circuit. Keep it in frame through the hairpins and try to beat your best tracking streak.                                             |
| **Silverstone · Formula One** | Track the red No. 07 in a five-car field around an approximate **5.891 km** Grand Prix layout. Take the **Tracking helicopter** for flights at up to **90 m/s**.                |
| **Ateneo · Loyola Heights**   | Choose from **18 campus launches**. Fly through the college quadrangles, past Katipunan Avenue or east across the Marikina River.                                               |

<table>
  <tr>
    <td width="50%"><img src="docs/images/map-park.png" width="100%" alt="Hoop slalom in the practice park with numbered gates and flight instruments"><br><strong>Practice park · Hoop slalom</strong></td>
    <td width="50%"><img src="docs/images/map-rally.png" width="100%" alt="Aerial view of the gravel rally circuit and its hairpin turns"><br><strong>Rally circuit</strong></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/images/map-silverstone.png" width="100%" alt="Aerial view of the Silverstone Formula One circuit with pit buildings and grandstands"><br><strong>Silverstone · Formula One</strong></td>
    <td width="50%"><img src="docs/images/map-ateneo.png" width="100%" alt="Simulated aerial view across SEC Field toward Matteo Ricci Hall, JGSOM and PLDT-CTC"><br><strong>Ateneo · Loyola Heights</strong></td>
  </tr>
</table>

## Your flight station

- **See the flight and the frame.** Open **View settings** (the eye) for a live **Camera inset**, a split view or the stabilized camera alone.
- **Put the sticks in your hands.** Pair a phone for two-stick control with DJI Modes **1, 2, and 3**, or use the keyboard. Centered sticks brake into a hover; takeoff and landing are automatic.
- **Make the shot.** Adjust gimbal tilt, line up the thirds grid, and capture **1280 × 720 PNGs** without interface overlays. Download your favorites from the photo gallery.
- **Tune your aircraft.** Adjust speed, acceleration, braking, and camera response. Start from the DJI Mini 4 Pro, Air 3, Mavic 3 Classic, Tracking helicopter (H125), or Sikorsky S-70 Black Hawk presets; applied settings are saved locally.
- **Set up your workspace.** Click the speed or altitude gauge to check vertical speed, distance from launch and camera tilt. Open **Flight menu → Guide & controls** for help with flying, pairing and layouts.

No account or phone app required. Run locally and fly offline once the app is installed and built, including the bundled campus map. Local phone control supports Android USB or Wi-Fi; a hosted deployment supports wireless pairing over Wi-Fi or mobile data.

Takeoff is a working prototype with an assisted-flight model, approximate aircraft presets, and simplified scenery. See [Current scope](#current-scope) for simulation limits.

[Open a hosted version](#open-a-hosted-version) · [Controls](#controls) · [Map details](#practice-maps) · [Troubleshooting](#troubleshooting) · [Development](#development)

## Open a hosted version

Open [Takeoff on Render](https://takeoff-0qrz.onrender.com/) on your laptop. No local installation is needed.

1. Use a current WebGL 2 browser. Fly with the keyboard right away or continue below to pair a phone.
2. Open **Flight menu → Pair phone**. Scan the QR code with the phone camera or use **Copy phone link** to open the full link on the phone.
3. Rotate the phone to landscape, center both sticks, and select **Enable controls**.
4. Close the pairing dialog on the laptop, then select **Take off** on either device.

Both devices need internet access. They can use the same Wi-Fi, different networks, or mobile data. Each laptop page has its own private pairing link; keep the link with the person controlling that flight. Reloading in the same tab keeps the phone paired. Restarting the server requires a new link. Multiple stations can practice independently, up to the prototype's 32-session limit; performance at that capacity has not been measured.

**Phone USB on a hosted app:** plugging in an Android phone does not give a website access to the existing ADB connection. Direct cable-only control uses the [local USB setup](#usb-use-the-cable-instead-of-wi-fi). OS-supported USB tethering can provide internet for the hosted version, but controls still use the hosted relay; this is not a direct USB control transport. The hosted UI offers wireless pairing only.

[Hosting instructions](docs/HOSTING.md) include a free Render deployment configuration for running your own instance.

## Get started

These steps are for running Takeoff on your own laptop. Learners using a hosted link can skip them.

### What you need

- A Mac with Node.js **22.12 or newer** and npm.
- A laptop browser with WebGL support. Google Chrome is used by the automated browser tests.
- Optionally, an Android phone with a browser. USB control also needs a data-capable cable, USB debugging, and Android SDK Platform-Tools on the Mac.

The current setup has been exercised on Mac and Android. Other desktop and phone combinations have not been verified.

### Start the simulator

In this project directory, run:

```sh
npm ci
npm run build
npm start
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080) on the laptop. Leave the terminal running while you fly. Press **Ctrl+C** there when you are finished. Future sessions only need `npm start`, unless the app has changed and needs rebuilding.

If port 8080 is already in use, choose another port:

```sh
PORT=8082 npm start
```

Then open [http://127.0.0.1:8082](http://127.0.0.1:8082). Use that same port for phone connection checks and manual USB commands below. **Connect USB phone** automatically uses the running server's port.

### Your first flight with the keyboard

1. Start at **Practice park → Sculpture plaza**. The keyboard is ready by default.
2. Select **Take off** or press **T**. The drone climbs automatically to 3 m.
3. Hold **W** briefly to climb toward 4 m, then release it. Watch the drone brake into a hover.
4. Use the **arrow keys** to move and **A / D** to turn. Press **V** to switch to the drone camera.
5. Use **R / F** to frame the orange sculpture. Press **C** to capture it. Open **Photo gallery** beside the shutter and select the thumbnail to download your shot.
6. Press **V** again for the observer. Fly over a clear spot and press **L** to land. The drone descends at its current location.

Press **Space** to pause or resume. After a collision, select **Reset flight**, then **Take off** to try again.

## Pair an Android phone

To use a physical **DJI RC231 / RC-N1** remote, build and install the [Takeoff Remote Android companion app](android/README.md). It connects the remote to the phone by USB and sends controls to the laptop over Wi-Fi or the hosted relay. It includes a stick/button monitor, DJI Modes 1–3, camera-dial input, and pause-on-disconnect behavior. A DJI Android SDK app key is required. Physical remote and phone compatibility still need verification; keep the real drone switched off.

The laptop renders the simulator; the phone sends controls and displays flight status. Keep both browser pages open. Only one phone can control a laptop session at a time. Pairing follows the laptop browser tab when you switch between Game, the menu, and Practice tool. After switching, center the sticks and select **Enable controls** on the same phone, then take off; you do not need to scan again.

For a hosted deployment, use the [wireless QR pairing steps above](#open-a-hosted-version). The following USB and LAN instructions apply to a local server.

### USB: use the cable instead of Wi-Fi

USB pairing bypasses the Wi-Fi network. The local server still runs on the Mac, and ADB forwards the phone's browser connection through the cable. On the phone, `127.0.0.1` reaches the Mac only after USB forwarding is set up.

1. Install [Android SDK Platform-Tools](https://developer.android.com/tools/releases/platform-tools) on the Mac, or use the copy installed by Android Studio.
2. Enable **Developer options → USB debugging** on the phone. See [Android's USB connection instructions](https://developer.android.com/tools/adb#Enabling) if you need help finding the setting.
3. Connect the phone with a data-capable USB cable. Unlock it and accept **Allow USB debugging?** if prompted.
4. On the laptop, open **Flight menu → Pair phone**, choose **USB cable · no Wi-Fi**, and select **Connect USB phone**.
5. Wait for **USB connection ready**. Scan the QR code with the phone's camera or open the complete **Open on phone** URL in its browser, including the part after `#`.
6. Rotate the phone to landscape. Leave both sticks centered and select **Enable controls**.
7. Close the laptop pairing dialog. Pairing automatically selects **Phone** as the control source.
8. Select **Take off** on either device to begin flying.

The app finds ADB through `PATH`, the usual macOS Android SDK location, `ANDROID_HOME`, `ANDROID_SDK_ROOT`, or `ADB_PATH`. If it cannot find a separately downloaded copy, start the server with its absolute path, for example:

```sh
ADB_PATH="$HOME/Downloads/platform-tools/adb" npm start
```

Run **Connect USB phone** again after reconnecting the cable or restarting ADB if the phone can no longer reach the simulator.

<details>
<summary>Manual USB setup and removal</summary>

If `adb` is available in your terminal, you can set up forwarding yourself:

```sh
adb devices
adb -d reverse tcp:8080 tcp:8080
adb -d reverse --list
```

For a server running on port 8082, replace both occurrences of `8080` with `8082`. The forwarding list should contain the matching pair, such as `tcp:8082 tcp:8082`. `-d` selects a USB device; leave only the intended USB phone connected.

Remove this forwarding when finished:

```sh
adb -d reverse --remove tcp:8080
```

If the terminal reports `adb: command not found`, use the executable's full path or the app's **Connect USB phone** button.

</details>

### Local Wi-Fi

1. Connect the laptop and phone to the same local network.
2. Stop the existing server with **Ctrl+C**, then start it with network access enabled:

   ```sh
   npm run start:lan
   ```

   To use port 8082 instead: `PORT=8082 npm run start:lan`.

3. On the laptop, open **Flight menu → Pair phone** and choose a **Wi-Fi** address from the **Connection** menu. If several addresses appear, choose the interface connected to the phone's network.
4. Scan the QR code or open the displayed URL on the phone. Rotate to landscape and select **Enable controls**.
5. Close the pairing dialog and select **Take off** on either device. No separate laptop start is needed for a grounded flight.

Allow the local Node server through the Mac firewall if prompted. Guest or classroom networks can block connections between devices; use USB if the phone cannot reach the laptop.

### Pausing, resuming, and changing phones

**Pause controls** on the phone disables its input and pauses the flight. To continue after pausing or hiding either page, return to both pages and close any open laptop dialogs. Center the sticks and tap **Enable controls** on the phone. For an airborne flight, tap **Resume game** on the phone or **Resume** on the laptop. If the drone is grounded, select **Take off** on either device. After a collision, select **Reset flight** on the laptop first.

Brief network delays center the sticks. Takeoff ignores input older than 250 ms and pauses the flight after a 2-second input gap or a 3-second lapse in laptop status. If the connection stays open, previously enabled controls recover automatically with centered sticks. Tap **Resume game** to continue a paused flight. **Pause controls** cancels automatic recovery.

If either browser loses its connection to the relay, keep both pages open. They retry automatically using the same pairing link while the session is valid. Once the phone reconnects, tap **Enable controls**, then **Resume game** for an airborne flight.

Keep the phone awake. The controller requests a screen wake lock where supported; if it says **Set screen timeout manually**, adjust the phone's timeout. Plain HTTP over Wi-Fi cannot use this feature. **Fullscreen** on the phone hides browser controls where supported, and **Stick size** adjusts the touch areas.

To replace the controlling phone, open **Flight menu → Pair phone** and select **Revoke phone & renew link**, then pair with the new QR code. A second phone cannot take over an occupied session. Reloading the laptop page retains pairing in the same tab and pauses controls. Links expire after 12 hours; after restarting the server or closing the laptop tab, use the current pairing link.

To return to keyboard practice, open **Flight menu → Controls** and choose **Keyboard**. Select **Take off** from the ground or **Resume** in the air.

## Controls

The phone's **Stick mode** menu follows the layouts in [DJI's remote controller guide](https://developer.dji.com/mobile-sdk/documentation/introduction/component-guide-remotecontroller.html). **Mode 2** is the default. The selected mode is saved in the phone browser. Changing it centers both sticks and pauses controls; select **Enable controls**, then take off from the ground or tap **Resume game** on the phone.

| Stick mode       | Left stick up / down | Left stick left / right | Right stick up / down | Right stick left / right |
| ---------------- | -------------------- | ----------------------- | --------------------- | ------------------------ |
| Mode 1           | Pitch                | Yaw                     | Throttle              | Roll                     |
| Mode 2 · Default | Throttle             | Yaw                     | Pitch                 | Roll                     |
| Mode 3           | Pitch                | Roll                    | Throttle              | Yaw                      |

In assisted flight, throttle commands climb / descent, yaw turns the drone, pitch commands forward / backward movement, and roll commands sideways movement. DJI's Mobile SDK mobile remote controller itself supports only Mode 2; Modes 1 and 3 here are simulator practice layouts.

In Practice, select **FPV quad · Acro** under **Drone parameters** to open the fixed onboard camera and fly with manual throttle. The right stick in Mode 2 commands pitch and roll rates. Centering it stops rotation while keeping the current attitude. Center throttle is trimmed to hover when level. On the keyboard, use **W / S** for throttle, **A / D** for yaw, and the arrow keys for pitch and roll. Take off and Land remain automatic.

The action table below uses Mode 2.

| Action                     | Phone                                              | Keyboard                     |
| -------------------------- | -------------------------------------------------- | ---------------------------- |
| Climb / descend            | Left stick up / down                               | W / S                        |
| Turn left / right          | Left stick left / right                            | A / D                        |
| Move forward / backward    | Right stick up / down                              | ↑ / ↓                        |
| Move sideways left / right | Right stick left / right                           | ← / →                        |
| Tilt camera up / down      | Hold the Tilt buttons                              | R / F, or Camera tilt slider |
| Take off / land            | Take off / Land buttons                            | T / L                        |
| Take a photo               | Camera shutter button                              | C                            |
| Pause / resume             | Pause controls / Enable controls, then Resume game | Space                        |

Movement follows the drone's heading. When the drone faces you, its rightward movement appears leftward in the fixed observer view. Releasing the sticks or movement keys commands a stop, with a short braking response into hover.

Open **Location** using the pin at the top left. **Speed limit** offers 5 m/s, 10 m/s, and the configured drone's maximum, omitting caps above that maximum. The helicopter also offers **20, 50, and 85 m/s**; 85 m/s matches the F1 car's maximum speed. This temporary cap does not change your saved settings. Maximum horizontal speed includes diagonal movement. The default trainer flies at up to 20 m/s, accelerates at 5 m/s², and brakes at 8 m/s², taking about four seconds to accelerate and 25 m to stop from full speed with centered sticks. Its manual climb and descent limits are 5 m/s; automatic takeoff and landing are slower.

To change aircraft or handling, open **Flight menu → Drone parameters**. Choose the trainer, a commercial preset, **Tracking helicopter**, **Sikorsky S-70 Black Hawk**, or **Custom**, then adjust horizontal speed, independent climb and descent speeds, turn speed, acceleration, braking, camera tilt speed, and vertical field of view. **Apply settings** updates the simulation and saves the configuration in this browser. **Cancel** discards the draft, and **Restore trainer defaults** fills the draft with the original quadcopter profile. Opening setup or the guide pauses flight; close the dialog and explicitly resume when ready. Changing aircraft model resets the flight and tracking session at a clear launch point; photos remain in the gallery.

**Tracking helicopter** is a virtual assisted-flight aircraft modeled on the Airbus H125 for F1 tracking, with a three-blade main rotor (10.69 m diameter), two-blade tail rotor, curved landing skids, glazed cockpit, and underslung camera. It reaches **90 m/s (324 km/h)** with **20 m/s²** acceleration and **25 m/s²** braking, climbs at **15 m/s**, and descends at **10 m/s**. **Sikorsky S-70 Black Hawk** adds an unarmed utility helicopter preset based on [Sikorsky's S-70 dimensions](https://lockheedmartin.com/content/dam/lockheed-martin/rms/documents/black-hawk/9221_S-70_Brochure_2026_web.pdf#page=9), with a four-blade **16.36 m** main rotor, 20°-canted tail rotor, wheeled landing gear, twin engine nacelles, and a **74.5 m/s** cruise preset. Both helicopters use heading-aware ground clearance and multi-section rotor/tail collision envelopes, and automatically shift launch pads if a spot sits too close to trees or buildings. Editing any preset's parameters creates a custom profile while preserving the selected airframe after saving or reloading.

Commercial presets use the manufacturers' published unfolded dimensions and maximum horizontal, ascent, and descent speeds: [DJI Mini 4 Pro](https://www.dji.com/mini-4-pro/specs), [DJI Air 3](https://www.dji.com/air-3/specs), and [DJI Mavic 3 Classic](https://www.dji.com/mavic-3-classic/specs). Each preset renders its own airframe, sensor/camera housing, gimbal placement, and rotor clearance. Turn rate, acceleration, and braking are simulator estimates, and preset maximum speeds do not incorporate regional firmware limits.

The drone body banks during movement while the camera horizon stays level. Turning the drone changes camera heading; gimbal tilt changes its vertical angle independently. Takeoff and landing are automatic maneuvers; movement input resumes after takeoff finishes.

Click the flight view after using a menu or slider to restore keyboard focus. Click either gauge to open the **Camera tilt** slider. When **Phone** is selected, use the phone’s tilt buttons.

### Views and flight information

Open **View settings** (the eye at the top right) to select an observer camera, arrange your views or change display options. **Observer only** with **Follow drone** is the default. **Observer aids** and **Thirds grid** are off by default.

| Setting           | Use it to                                                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fixed view        | Drag to orbit, Shift-drag or right-drag to pan, and scroll to zoom. The viewpoint stays where you leave it. On touch screens, use one finger to orbit and two fingers to pan or pinch to zoom. |
| Follow drone      | Track the drone. Drag to orbit and scroll to zoom. Use **Reset follow view** beside the camera selector to restore the chase view.                                                             |
| Aircraft close-up | Orbit and zoom around the active aircraft while parked or in flight, with observer aids hidden for inspection.                                                                                 |
| Map overview      | See the whole selected map from above, with north toward the top.                                                                                                                              |
| Observer aids     | Show the ground grid, labels, flight trail, camera direction, and field-of-view outline.                                                                                                       |
| Thirds grid       | Place subjects using a rule-of-thirds guide in the camera view.                                                                                                                                |
| Campus trees      | Show or hide trees and their collisions across the Ateneo map. The setting is saved between visits.                                                                                            |
| Camera inset      | Keep the observer view and add a small live camera preview.                                                                                                                                    |
| Side by side      | Show both views with an adjustable divider. Drag the divider, or focus it and use arrow keys, to change the proportions. On narrow screens the views stack.                                    |
| Stacked           | Arrange the observer above the camera with an adjustable horizontal divider.                                                                                                                   |
| Camera only       | View the scene through the drone’s stabilized camera. Press **V** to switch between this and your previous layout.                                                                             |
| Observer only     | Use the full workspace for the observer, with flight instruments and capture controls still available.                                                                                         |
| Classic           | Keep the observer and camera in separate areas with a dedicated camera sidebar.                                                                                                                |
| Fullscreen        | Hide the browser controls where supported. The fullscreen button at the top right keeps your selected layout.                                                                                  |
| Low graphics      | Disable shadows and reduce rendering resolution on slower hardware.                                                                                                                            |

**Equalize views** gives each side of a split half the space. **Reset workspace** returns to the full-window follow view with the training aids and grid off. The browser saves your layout, divider positions and instrument transparency. Selecting **Exit fullscreen** or pressing **Escape** returns to the browser window.

In **Fixed view**, focus the observer and use **Alt + arrows** to pan, **Alt + Shift + arrows** to orbit and **Alt + plus/minus** to zoom. Unmodified arrow keys still fly the drone. Select **Reset fixed view** beside the camera selector to return to the launch viewpoint. You can switch away and back without losing adjustments. Changing locations resets the viewpoint.

The compass shows the aircraft’s heading in degrees. **Speed** is horizontal speed in m/s. **Altitude** is height in meters above the ground directly below the aircraft. The gauge scales use the selected speed limit and map ceiling. Flying horizontally maintains world altitude, so clearance decreases over rising terrain.

Click either gauge for **Flight details**. Vertical speed is positive while climbing. Distance from launch measures horizontal distance to the pad. Camera tilt ranges from −90° to +20°. Toggle **Transparent instrument panel** to change the gauge background.

To clear the view, press **H** or choose **Flight menu → Hide instruments & controls**. Press **H** again or move the pointer and select **Show controls** to bring them back. **Escape** dismisses an open panel or dialog. **?** opens the Controls tab of the guide and pauses practice.

### Practice maps

Open **Location → Map** to choose **Practice park**, **Rally circuit · Tracking**, **Silverstone · Formula One**, or **Ateneo de Manila · Loyola Heights**. All maps have a **300 m** simulator ceiling. The park has a **240 × 240 m** flight area and the rally stage has a **740 × 680 m** flight area. Silverstone has an approximate full-size **5.891 km** GP lap with **1 km of open approach space beyond the circuit on every side**. The Ateneo flight area spans **2,650 × 2,200 m** with clipped corners. The launch sites are on campus. Fly west over [Katipunan Avenue](docs/images/ateneo-katipunan.png) or east across the [Marikina River](docs/images/ateneo-marikina.png) without changing maps.

In the park, the route menu offers **Sculpture plaza** for free flight and three obstacle courses:

| Route          | Challenge                                                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Hoop slalom    | Seven hoops with turns and altitude changes, rising to 9 m and descending again. Clear diameters shrink from 4.7 m to 2.3 m. |
| Window gaps    | Five walls with offset openings at different heights. The last window measures 1.6 × 1.6 m.                                  |
| Tight corridor | A covered passage with two right-angle turns, a low beam, and a 1.6 × 1.6 m exit.                                            |

Choose a route to start at its entrance, then select **Take off**. Start with the **5 m/s** speed limit; brake before turns and small openings. Fly through the numbered gates in order and in the direction of the route. The next gate is pale gold, cleared gates turn green, and the flight view shows the count and the next gate's altitude and opening width. Observer aids add a dashed route through the gate centers. Hoops, wall edges, roofs, and beams are solid obstacles and remain visible with aids off. **Reset flight** returns to the selected entrance and clears route progress. You can explore all three courses from free flight; selecting one enables its progress tracking.

![Hoop slalom with numbered gates and route progress](docs/images/practice-routes.png)

Choose **Rally circuit · Tracking** to practice keeping a moving subject in frame. An orange rally car follows a closed gravel circuit at **10–22 m/s (36–79 km/h)**, slowing for hairpins and accelerating along the straights. The car starts when the drone finishes taking off. Climb to **10–20 m** for a wider view, then use movement, yaw, and camera tilt to frame it; a **20 m/s** flight limit helps when following it. The tracking panel shows the current lap and car speed, the percentage of airborne practice time the car is in frame, and the current and best uninterrupted framing streaks. Framing uses the visible car as its subject and checks for occlusion. The car is a collision obstacle. Pausing freezes its position and statistics; landing stops it, and **Reset flight** resets the car, drone, and tracking statistics. Camera-only, fullscreen, phone controls, and photo capture also work in this stage.

Choose **Silverstone · Formula One** and launch beside [Hamilton Straight](docs/images/silverstone-grid.webp). Track the [red No. 07](docs/images/silverstone-car.webp) in a five-car field. Only the red car counts toward your framing streak. The cars follow the rubbered-in [racing line through Stowe](docs/images/silverstone-stowe.webp), bunch up under braking and spread out on the straights.

Use **Map overview** to learn the route. Look for the start lights, striped kerbs, braking boards, gravel traps, catch fences, pit garages, grandstands and the folded roof of the [Silverstone Wing](https://populous.com/showcases/silverstone-circuit). All five racing cars, the start gantry, barriers, trees and buildings are collision obstacles. Select **Tracking helicopter** to keep pace and use the surrounding open area for approaches and wide turns. Tracking feedback, pausing, reset, phone controls and photo capture work as in the rally stage.

The centreline is approximated from [Silverstone's published circuit map](https://www.silverstone.co.uk/sites/default/files/pdf/British%20Grand%20Prix%202025%20Map.pdf) and uniformly scaled to the [FIA's 5.891 km circuit length](https://www.fia.com/system/files/decision-document/2025_silverstone_event_-_circuit_map_-_silverstone_2025.pdf). Corner radii, scenery, and the **30–85 m/s (108–306 km/h)** speed profile are illustrative.

On the campus, **Launch location** offers 18 views. Start at **Science Education Complex** to see the curved covered walk, classroom wings, and brick stair towers. Select **Matteo Ricci Hall** to face the other way from the same field. **Gonzaga Hall** starts in the Zen Garden and **Faura Hall** starts beside Red Brick Road. You can also start at **Xavier Hall, Church of the Gesù, Areté, Rizal Library, Blue Eagle Gym, Manila Observatory, Horacio de la Costa Hall, Ricardo & Rosita Leong Hall, or JG School of Management**.

Five spots cover the **University Residence Halls (URH)**. Start at **Cervini Hall** or **Eliazo Hall** to compare the terracotta screens and entrance canopies. **University Dormitory · North Tower** looks across the drop-off from beside the recreation room. **University Dormitory · South Tower** looks toward the lobby from the parking area. Select **International Residence Halls** for the curved façade facing Cervini Field. The court at Cervini and the lightwells in both towers are open from above.

Each launch checks for clearance and a line of sight at a 3 m hover. The Gesù and Blue Eagle Gym spots start on the centerline of the main entrance with the camera tilted up to frame the façade. Pads and amber exercise markers are simulator additions. Switching maps or spots pauses and resets the flight. Existing photos stay in the gallery. Enable phone control again after changing locations. **Flight menu → Reset flight** returns to the selected spot.

The campus uses mapped building footprints, paths, roads, and fields in a WGS84 local meter projection. **One scene unit is one meter**, horizontally and vertically, with no terrain exaggeration. Each aircraft uses its own published unfolded dimensions (for example, **0.326 × 0.2588 × 0.1058 m** for the trainer and [DJI Air 3](https://www.dji.com/air-3/specs), **10.69 m** main rotor for the H125 tracking helicopter, and **16.36 m** main rotor for the Sikorsky S-70 Black Hawk). Collision checks use each aircraft's physical envelope (with heading-aware rotor and tail sections on helicopters) and subdivide fast movement to detect thin obstacles.

Terrain across the flight area comes from **30 m SRTM elevation data**. Both carriageways of Katipunan follow a shared grade. The simulator subdivides the graded surface into a **15 m grid** to smooth the transitions around level platforms, then blends the riverbanks into the surrounding slopes. The finer grid adds interpolated points between survey samples. The two platforms at the Gesù and Blue Eagle Gym are leveled locally using the mean elevation of each building’s mapped corners. Other entrances blend into the surrounding slopes, with level terraces for the pool and covered courts. At URH, local terraces align the entrances with their drives. The towers share a lobby elevation, with a lower storey exposed on the slope. Roads, fields, launch-pad markings, camera rays and ground contact follow the same triangle surface. These historical radar elevations represent broad slopes and can include vegetation and structures. Individual platforms, curbs and stairs are smaller than the grid can resolve. The simulator's boundary and ceiling describe its practice area.

### Campus model and references

The [building models](src/maps/landmarks.ts) use mapped footprints and estimates from exterior photographs. The [university campus map](https://icce2024.ateneo.edu/ICCE2024_ProgramBook.pdf#page=21) and [venue directory](https://sites.google.com/ateneo.edu/lsreservations/he-venues/venue-availability) help identify the halls and classroom levels. The simulator uses the same roof triangles for rendering and flight collisions. You can descend into Faura’s courtyard or fly between the columns under SEC Walk and EDSA Walk. Small details such as window fins, signs, and solar panels share the main building’s collision surface.

| Area                                                                                  | Reference and interpretation                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC, Matteo Field, JGSOM and PLDT-CTC                                                 | [Aerial view across SEC Field](https://meijinow.jp/global/university/3613) and [campus aerial by Gio Ozaeta Tantoco](https://x.com/TeamAMDG/status/1317640095210467328) guide the roof ridges, tower locations, and curved walk. The [architect’s expansion description](https://www.rchitects.ph/projects/project/pldt-ctc-amp-jgsom-building-expansions/) and [The GUIDON’s reporting](https://theguidon.com/2015/01/pldt-ctc-jgsom-buildings-undergo-expansion/) inform the solar roofs and different heights of JGSOM and CTC.                                                                                                                                                                                                                                      |
| Matteo Ricci Hall                                                                     | The model estimates the five-storey design from [renovation plans](https://theguidon.com/2025/06/ateneo-admin-begins-matteo-ricci-hall-renovations-students-seek-alternative-study-spaces-during-construction-period/) and [an August 2026 construction photo](<https://commons.wikimedia.org/wiki/File:Matteo_Ricci_Hall_(Ateneo_de_Manila_University)_1Aug2026_01.jpg>). Final finishes and completion status are unverified.                                                                                                                                                                                                                                                                                                                                         |
| College Lane and the quadrangles                                                      | [Ateneo Physics News](https://ateneophysicsnews.wordpress.com/2010/08/03/a-brief-history-of-the-ateneo-de-manila-universitys-department-of-physics-from-manila-observatory-to-padre-faura-hall/), [The GUIDON’s campus tour](https://interactive.theguidon.com/2022/08/frozen-in-time/), [Xavier Hall photos](<https://commons.wikimedia.org/wiki/Category:Xavier_Hall_(Ateneo_de_Manila_University)>), and the [campus building gallery](https://commons.wikimedia.org/wiki/Category:Buildings_of_Ateneo_de_Manila_University) guide the façades. A [view past the old library toward MVP](<https://commons.wikimedia.org/wiki/File:Ateneo_campus_academic_buildings_(Katipunan,_Quezon_City;_05-13-2022).jpg>) shows the brick promenade, tree row, and asphalt lane. |
| Gesù, Areté and Rizal Library                                                         | The architects’ pages for [Gesù](https://www.rchitects.ph/projects/project/church-of-the-gesu/) and [Rizal Library](https://www.rchitects.ph/projects/project/ateneo-rizal-library/), [Ateneo’s Areté description](https://sites.google.com/ateneo.edu/sustainabledevelopmentgoals/initiatives/arete), and [library venue information](https://sites.google.com/ateneo.edu/9rlic/venue) guide the church shell, glazed cupola, arts wings, and five-storey library.                                                                                                                                                                                                                                                                                                     |
| [Church of the Gesù in Takeoff](docs/images/ateneo-gesu.png)                          | [RCHITECTS’ aerial and exterior views](https://www.rchitects.ph/projects/project/church-of-the-gesu/) guide the mirrored roof planes, seven entrance supports, side louvers, and glass lantern. The cross sits on the entrance axis. The detached bell tower stands to the right when viewed from Bellarmine Field.                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| [Blue Eagle Gym in Takeoff](docs/images/ateneo-blue-eagle-gym.png)                    | [The GUIDON’s description of the Katipunan frontage](https://theguidon.com/2019/12/70-years-on-the-hill-the-blue-eagle-gym/), [2025 renovation photographs](https://commons.wikimedia.org/wiki/Category:Blue_Eagle_Gym), and the [eagle close-up](https://www.positivelyfilipino.com/magazine/remembering-the-ateneos-immortals) guide the east–west vault, blue arch trim, ramps, side galleries, and modeled relief. The arch radius, canopy dimensions, and feather shapes are estimates.                                                                                                                                                                                                                                                                            |
| [Cervini](docs/images/ateneo-cervini.png) and [Eliazo](docs/images/ateneo-eliazo.png) | [Cervini’s entrance](https://manila-photos.blogspot.com/2010/05/for-men.html), [Eliazo’s entrance](https://manila-photos.blogspot.com/2010/05/for-women.html), [both halls and Alingal](https://lakansining.wordpress.com/2016/05/16/quezon-city-college-life-at-the-ateneo-de-manila/), and [The GUIDON’s 2026 photograph](https://theguidon.com/2026/03/behind-closed-dorms-a-look-into-recent-university-residence-halls-changes/) guide the screen patterns, window bays, carports, and approaches.                                                                                                                                                                                                                                                                 |
| [University Dormitory](docs/images/ateneo-university-dormitory.png)                   | [RCHITECTS’ project description and photos](https://www.rchitects.ph/projects/project/university-dormitory-admu-campus/) show the seven-storey wings, red stair towers, and shared lobby. [Entrance](https://commons.wikimedia.org/wiki/File:Ateneodormitoryjf1830_03.JPG) and [side views](https://commons.wikimedia.org/wiki/File:Ateneodormitoryjf1821_02.JPG) guide the hip roof, turning circle, and parking area. The floor heights and amount of the lower level visible are estimates.                                                                                                                                                                                                                                                                          |
| [International Residence Hall](docs/images/ateneo-international-residence.png)        | [PIPAC’s field-side photo](https://www.pipac.com.ph/seminars-and-workshops/accommodations/) shows the step between the wings, glazed stair, window hoods, and columns. The [residence models](src/maps/residences.ts) use the mapped outer walls and the inner rings at Cervini and both towers. Roof profiles, rear façades, and individual window positions are interpreted from available views.                                                                                                                                                                                                                                                                                                                                                                     |

The [college halls](src/maps/college.ts) include the stepped wings of Leong and Social Sciences, the three curved shells at Areté, the glass link to its Innovation Wing, and open ground-floor galleries at Xavier, Gonzaga, Berchmans, Kostka and the old Rizal Library. The [2022 campus walk](https://www.flickr.com/photos/treetop_apple_juice/sets/72177720297780081/) and [aerial view of Areté](https://commons.wikimedia.org/wiki/File:Universit%C3%A0_Ateneo_de_Manila.jpg) informed the windows, entrance screens, roof shapes and setbacks.

The [school, recreation and service buildings](src/maps/campus-facilities.ts) include the inner courts at Walter Hogan, Benigno Mayo, the Center for Math, Science and Technology and Senior High. The covered courts have sloped roofs with open space between their supports. A [southern campus aerial](<https://commons.wikimedia.org/wiki/File:Ateneo_de_Manila_University_bird%27s_eye_view_(Loyola_Heights)_26Oct2025_02.jpg>) helped place the track, sports facilities and grade school roofs. The [Manila Observatory field view](https://lakansining.wordpress.com/2016/05/16/quezon-city-college-life-at-the-ateneo-de-manila/) guided the shape of its observation shutters and window bays. The 165 mapped campus buildings vary in detail. Smaller halls, offices and outbuildings share façade designs. Heights, entrances, roof slopes and connecting walks are estimates.

### Katipunan Avenue and the Marikina River

For the northbound panorama, open **Location** and select **Ateneo de Manila · Loyola Heights**. Set **Launch location** to **Blue Eagle Gym**. Open **View settings** (the eye) and choose **Fixed view** with the **Observer only** layout. This frames Katipunan, Moro Lorenzo Field and the vault of the gym together. Select **Take off** to set the traffic in motion. The drone camera still faces the eagle over the entrance.

[![The northbound view over Blue Eagle Gym, Moro Lorenzo Field and Katipunan Avenue](docs/images/ateneo-preview.webp)](docs/images/ateneo-katipunan.png)

At street level, look for the Sacred Heart statue on the **Church of the Gesù** forecourt, the parked e-jeep at the **Blue Eagle Gym** waiting shed and the bookstore beside the **Gate 2.5** footbridge. The [scenery guide](docs/SCENERY.md) includes close-ups, flight obstacles, visual references and texture credits.

From **Blue Eagle Gym**, look south toward Aurora Boulevard for [Blue Residences](docs/images/ateneo-blue-residences.png). Its [mapped tower outline](https://www.openstreetmap.org/way/1066990142/history) retains the angled wings. The importer restores the **41 storeys and 132.2 m** recorded in the earlier map revision and [The Skyscraper Center](https://www.skyscrapercenter.com/building/x/31665). The [seventh-floor plan](https://smdclbndiv1group3.weebly.com/uploads/1/4/0/5/14054635/blue_presentation.pdf#page=6) and [exterior photographs](https://www.manilacondohub-smdc.com/property/blue-residences) informed the pool terrace, blue fins and parking levels. The tower, podium, entrance columns and rooftop enclosure have separate collision surfaces. The covered drive remains open.

Look north along [Katipunan Avenue](docs/images/ateneo-katipunan.png) for Torre Lorenzo Loyola, Prince David, One Burgundy Plaza and Vista Residences. The [avenue models](src/maps/katipunan.ts) use separate OpenStreetMap outlines for upper floors where available. [Views toward Loyola Heights](<https://commons.wikimedia.org/wiki/File:Katipunan_Avenue_(Loyola_Heights)_14May2026_01.jpg>), [the Burgundy frontage](<https://commons.wikimedia.org/wiki/File:Katipunan_Avenue-Burgundy_NB_drone_(Quezon_City;_07-19-2026).jpg>) and [the flyover](<https://commons.wikimedia.org/wiki/File:Katipunan_Avenue-Escopa_drone_(Quezon_City;_01-01-2026).jpg>) guided the setbacks, rooflines, stair towers, window patterns and street-level shops. The [scenery guide](docs/SCENERY.md#along-katipunan-avenue) shows The Pop Up, Blackbox above Army Navy and U.P. Town Center. Each has its own model. Façade details and unmeasured heights are estimates. Smaller shops share a design.

The [street model](src/maps/streets.ts) uses mapped lane counts, cycle lanes and crossings. The planted median follows the gap between carriageways. Five pedestrian bridges have raised decks and stairs, including the walkway to Regis Center. The [Katipunan flyover](docs/images/ateneo-katipunan-flyover.png) and [Marikina River crossing](docs/images/ateneo-marikina.png) have sloped approaches, railings and open spans between supports. The [riverbanks](https://www.openstreetmap.org/relation/1723155) follow the mapped channel. River elevation, bridge profiles and unmarked widths are approximate. The [surrounding neighborhoods](src/maps/surroundings.ts) use simplified footprints and omit some minor streets and buildings. Their shared [district facades and roofs](src/rendering/district-textures.ts) add pitched metal roofs, flat roof copings and facade storeys for houses, walk-ups, commercial blocks and apartments, keeping every roof at or below its obstacle height.

The [paving model](src/rendering/campus-paving.ts) includes 26 mapped parking areas on campus, the [lot beside The Pop Up](https://www.openstreetmap.org/way/197152379), the estimated parking area beside the North Tower, bike lane markings and crossings. Most road widths, stripe positions, stall layouts, and the offset of the brick promenade are estimates. The scene does not reproduce temporary construction or all recent traffic changes.

The [planting model](src/maps/vegetation.ts) combines mapped trees and green spaces with estimated groves, roadside rows, gardens and riverbank trees. Campus acacias are about **13–19 m tall**, with separate collision shapes for trunks, branches and canopies. Narra, mast trees, palms and shrubs fill out the streets and gardens. **Campus trees** toggles the plants, their shadows, their reflections and their collisions on this map and saves the preference. Tree locations, sizes and species are approximate.

The campus and neighborhood geometry comes from [OpenStreetMap](https://www.openstreetmap.org/way/138294127), © OpenStreetMap contributors. The base extract dates to **13 December 2026**. The [U.P. Town Center property outline](https://www.openstreetmap.org/way/51260262) was added on **16 December 2026**. The bundled [campus](public/data/ateneo-campus.json) and [neighborhood](public/data/ateneo-surroundings.json) datasets are derived data distributed under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Run [the campus importer](scripts/import-ateneo.py) first, then [the neighborhood importer](scripts/import-surroundings.py) using the public OSM API extracts listed in each script. [Ateneo Areté](https://arete.ateneo.edu/) provides the university's own information about the arts venue.

The bundled [elevation dataset](public/data/ateneo-elevation.json) and [eastern skyline](public/data/ateneo-horizon.bin) use SRTM data courtesy of the U.S. Geological Survey, distributed through [Mapzen/AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/). The source survey dates to 2000. See the provider's [data sources](https://github.com/tilezen/joerd/blob/master/docs/data-sources.md) and [attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). To regenerate both files after importing campus geometry, download the source tile named in the dataset and run `python3 scripts/import-elevation.py N14E121.hgt.gz`.

## Photos

Select **Capture photo**, press **C**, or use the phone shutter while practice is running. Open **Photo gallery** beside the laptop shutter and select a thumbnail to download its **1280 × 720 PNG**.

Photos contain only the drone camera image. The drone model, observer aids, thirds grid, crosshair, and interface labels are excluded.

The gallery keeps the six most recent captures in memory. **Download your favorites before switching to Flight Rush, leaving the page or reloading.** Resetting the flight and changing maps preserve the gallery. Takeoff never uploads photos or saves them to disk automatically.

## Troubleshooting

| Problem                                                | What to check                                                                                                                                                                                                                                                    |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connection refused on the laptop                       | Confirm `npm start` is still running. Use the port selected at startup and run `npm run build` if the server says the app is missing.                                                                                                                            |
| Connection refused on the phone over USB               | Select **Connect USB phone** again. Then open `http://127.0.0.1:8080/api/health` on the phone, substituting your port. `{"ok":true}` confirms the USB path reaches the server; return to the full pairing URL to control the simulator. Use `http`, not `https`. |
| No USB debugging prompt                                | Check `adb devices`. A device listed as `device` is already authorized and needs no new prompt. If it says `unauthorized`, unlock the phone, reconnect the cable, and check USB debugging.                                                                       |
| ADB is missing or no phone is found                    | Install Platform-Tools or set `ADB_PATH`. Check USB debugging and try a data-capable cable. If several USB devices are attached, leave only the intended phone connected.                                                                                        |
| No Wi-Fi option, or Wi-Fi will not connect             | Start with `npm run start:lan`, reload the laptop page, and pair using its Wi-Fi URL. Check the chosen network address and firewall. Networks with client isolation may require USB instead.                                                                     |
| Paired, but the sticks do nothing                      | Select **Enable controls** on the phone, then **Resume game** for an interrupted flight or **Take off** from the ground. Confirm **Controls** is set to **Phone** and that takeoff has finished.                                                                 |
| Keyboard keys do nothing                               | Choose **Flight menu → Controls → Keyboard**, click the flight view and select **Take off** or **Resume**.                                                                                                                                                       |
| Flight pauses after switching tabs or disconnecting    | Return to both pages and close open laptop dialogs. For phone control, select **Enable controls**, then **Resume game** on the phone. For keyboard control, select **Resume** on the laptop.                                                                     |
| Collision prevents resuming                            | Select **Reset flight**. If you use a phone, enable its controls again. Then select **Take off**.                                                                                                                                                                |
| Pairing link is rejected or another phone is connected | Select **Revoke phone & renew link** and pair using the new code.                                                                                                                                                                                                |
| Rendering is slow                                      | Enable **View settings → Low graphics** and close other demanding applications. If the browser reports a lost graphics context, reload and pair again.                                                                                                           |

## Current scope

The flight model approximates an assisted camera aircraft using bounded speed, acceleration, braking, yaw, and gimbal tilt. It does not model motors or aerodynamics. Touch sticks differ from a physical controller. Commercial and helicopter presets use published dimensions and speed limits with scale models and collision envelopes, while handling remains a simplified assisted-flight approximation.

Wind, battery behavior, obstacle avoidance, gamepad input, exposure controls, video recording, and a persistent gallery are not implemented. Colliding with a building, mapped tree, sculpture, ground, or practice boundary stops the exercise and requires a reset. Campus building collisions follow their footprints so open courtyards remain accessible.

## Development

UI changes follow the [Takeoff design rationale and research](docs/DESIGN.md): a flight-focused workspace, readable instruments, restrained surfaces, and functional icon controls.

For local development:

```sh
npm run dev
```

Use `npm run dev:lan` for Wi-Fi development or prefix either command with `PORT=8082` to change the port. The Node server serves the app and WebSocket connection together. Reload after editing; hot module replacement is disabled so code changes do not silently retain flight input.

See the [codebase guide](docs/CODEBASE.md) for module responsibilities and conventions.

### Checks

```sh
npm run format:check
npm run check
npm test
npm run build
npm run test:browser
```

Unit and WebSocket integration tests cover flight behavior, map boundaries, campus launch clearance, polygon collisions, stale input, controller ownership, reconnection, revocation, action deduplication, and USB forwarding. Browser tests use installed Google Chrome by default and start a production server on port **8081**; build first and keep that port free. They cover map/spot switching, photo preservation, direct keyboard and phone takeoff, takeoff readiness after pauses and resets, all workspace layouts, divider resizing, bottom instrument placement and saved preferences, keyboard operation of panel controls, fullscreen, narrow and short windows, PNG export, simultaneous touch input, release/cancellation, and disconnect/background pauses.

To use Playwright's Chromium instead:

```sh
npx playwright install chromium
BROWSER_CHANNEL=chromium npm run test:browser
```

Screenshots and failure traces are written to `test-results/`. Browser emulation complements physical-device testing; sustained touch behavior, USB/Wi-Fi reliability, and performance still need checks on the intended training hardware. Displayed RTT and receipt-to-frame timing are diagnostics, not measured touch-to-visible latency.

### How it works

- The laptop browser owns flight state and runs the simulation at a fixed 60 Hz step. The phone sends complete control inputs at approximately 60 Hz plus immediate changes.
- The Node server serves bundled assets, authenticates the laptop and phone session roles, and relays controls. Phone messages do not supply drone positions.
- The laptop centers stick input after 250 ms without a fresh message. Controls tolerate a 2-second input gap and a 3-second lapse in laptop status before pausing, then recover automatically with a neutral handshake. Page hiding, connection loss, send-queue overflow, and display stalls pause the exercise; resuming requires fresh input. Connection generations and sequence numbers reject old or repeated inputs.
- Takeoff, landing, and capture use action IDs and acknowledgments so retries cannot execute the same action twice within a connection generation.

The generic flight settings are in [src/flight/simulation.ts](src/flight/simulation.ts). The scene and camera rendering are in [src/rendering/world.ts](src/rendering/world.ts), and the phone controller is in [src/pages/controller.ts](src/pages/controller.ts).
