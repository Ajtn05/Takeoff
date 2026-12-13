The browser suite uses installed Google Chrome and the built production app. Run `npm run build` before `npm run test:browser`.

Both `/` and `/practice` open the full-window simulator. The mode chooser lives at `/menu`. Flight Rush checks open `/game` and cover menu navigation, takeoff, scoring, pause/resume, score banking, retry, persistent best scores, narrow layouts, and the paired-phone flow. `tests/game.test.ts` also flies 120 generated gates using actual control inputs to verify every maneuver and the course at maximum difficulty.

Chrome DevTools dispatches two simultaneous touch contacts to the controller. This verifies browser Pointer Events, separate capture ownership, neutral release/cancel, and the relayed simulation flow. It is an emulation check; it does not replace an actual Android device test.

The suite preserves screenshots and traces on failures. Successful runs also save simulator, game and controller screenshots under `test-results/` for visual inspection. Check the gauges, menus and flight actions at desktop, narrow and short window sizes. Browser fullscreen should preserve the selected layout.

Run `npm run test:hosted` to test the hosted wireless flow with a separate production server on port **8097**. It verifies public pairing, independent stations, revocation, and keyboard flight when pairing is unavailable. Loopback HTTP emulates the deployment; real hosting uses HTTPS and still needs physical-device and network-latency checks.
