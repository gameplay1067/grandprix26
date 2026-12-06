declare global {
  interface UltimateDesktopBridge {
    readonly platform?: string; readonly version?: string;
    setResolution(width: number, height: number): Promise<boolean>;
    setFullscreen(enabled: boolean): Promise<boolean>;
    isFullscreen(): Promise<boolean>;
    log(level: string, payload: unknown): void;
  }
  interface Window {
    ultimateDesktop?: UltimateDesktopBridge;
    __UR_BGM__?: { start(): void; activate(): void; setEnabled(value: boolean): void; setMaster(value: boolean): void; setVolume(value: number): void };
    __UR_SETTINGS__?: { read(): import('../input/InputManager.js').KeyBindings; pretty(key: string | null): string; refresh(): void };
    __UR_RENDER_ACHIEVEMENTS__?: () => string;
    __UR_RENDER_SCALE__?: number; __UR_FALLBACK_ACTIVE__?: boolean; __UR_MAIN_READY__?: boolean;
    __UR_ERROR_LOG__?: Array<Record<string, unknown>>;
    activateUltimateRacingFallback?: (reason?: string) => void;
    ULTIMATE_RACING_DIAGNOSTICS?: Readonly<Record<string, unknown>>;
    webkitAudioContext?: typeof AudioContext;
  }
}
export {};
