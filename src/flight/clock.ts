import { HOST_TIMEOUT_MS } from '../../shared/protocol';

export const FLIGHT_STEP_SECONDS = 1 / 60;
const MAX_FRAME_MS = 250;
export const STATUS_INTERVAL_MS = 100;

// Phone input has its own freshness check. A slow draw only needs to stop
// a phone flight when the display has missed the laptop status deadline.
export function displayStalled(elapsedMs: number, source: 'keyboard' | 'phone'): boolean {
  return elapsedMs > (source === 'phone' ? HOST_TIMEOUT_MS : MAX_FRAME_MS);
}

export class FlightClock {
  private accumulator = 0;

  get alpha(): number {
    return this.accumulator / FLIGHT_STEP_SECONDS;
  }

  advance(elapsedMs: number, paused: boolean, step: (seconds: number) => boolean): void {
    if (paused) {
      this.accumulator = 0;
      return;
    }
    if (elapsedMs <= 0) return;
    this.accumulator = Math.min(this.accumulator + elapsedMs / 1000, MAX_FRAME_MS / 1000);
    while (this.accumulator >= FLIGHT_STEP_SECONDS) {
      this.accumulator -= FLIGHT_STEP_SECONDS;
      if (!step(FLIGHT_STEP_SECONDS)) {
        this.accumulator = 0;
        break;
      }
    }
  }
}
