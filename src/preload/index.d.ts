import type { PiDesktopApi } from '@shared/ipc-channels';

declare global {
  interface Window {
    piApi: PiDesktopApi;
  }
}

export {};
