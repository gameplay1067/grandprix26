import { contextBridge, ipcRenderer } from 'electron';

interface DesktopBridge {
  readonly platform: string;
  readonly version: string;
  setResolution(width: number, height: number): Promise<boolean>;
  setFullscreen(enabled: boolean): Promise<boolean>;
  isFullscreen(): Promise<boolean>;
  log(level: string, payload: unknown): void;
}

const bridge: DesktopBridge = {
  platform: process.platform,
  version: process.env.npm_package_version || '2.2.8',
  setResolution: (width, height) => ipcRenderer.invoke('ur:set-resolution', { width, height }) as Promise<boolean>,
  setFullscreen: enabled => ipcRenderer.invoke('ur:set-fullscreen', Boolean(enabled)) as Promise<boolean>,
  isFullscreen: () => ipcRenderer.invoke('ur:is-fullscreen') as Promise<boolean>,
  log: (level, payload) => ipcRenderer.send('ur:log', { level, payload }),
};

contextBridge.exposeInMainWorld('ultimateDesktop', bridge);

window.addEventListener('error', event => {
  ipcRenderer.send('ur:log', {
    level: 'error',
    payload: { message: event.message, source: event.filename, line: event.lineno },
  });
});
window.addEventListener('unhandledrejection', event => {
  ipcRenderer.send('ur:log', {
    level: 'error',
    payload: { message: String(event.reason) },
  });
});
