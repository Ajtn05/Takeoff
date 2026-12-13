import type { IconName } from './icons';

export const VIEW_LAYOUTS = [
  {
    id: 'inset',
    label: 'Camera inset',
    icon: 'inset',
    description: 'Fly in the observer view with a live camera preview in the corner.',
  },
  {
    id: 'split',
    label: 'Side by side',
    icon: 'split',
    description:
      'Observer and camera next to each other. Drag the divider to resize or focus it and use the arrow keys for small adjustments. Narrow screens stack the views.',
  },
  {
    id: 'stacked',
    label: 'Stacked',
    icon: 'stacked',
    description: 'Observer above the camera. Drag the horizontal divider to resize.',
  },
  {
    id: 'camera',
    label: 'Camera only',
    icon: 'camera',
    description:
      'Practice framing through the drone camera. Flight instruments stay at the bottom.',
  },
  {
    id: 'observer',
    label: 'Observer only',
    icon: 'observer',
    description:
      'Use the whole workspace to watch the drone. Photo capture still uses the drone camera.',
  },
  {
    id: 'classic',
    label: 'Classic',
    icon: 'classic',
    description: 'Observer beside a dedicated camera sidebar.',
  },
] as const satisfies readonly { id: string; label: string; icon: IconName; description: string }[];

export type ViewLayout = (typeof VIEW_LAYOUTS)[number]['id'];
