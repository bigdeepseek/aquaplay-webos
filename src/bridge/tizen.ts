// The slice of the Tizen Web Device API that AquaPlay touches, mapped to webOS.
// Deliberately absent: filesystem, download, archive (Tizen self-update and
// file import), productinfo (licence device id) and tvinfo (Samsung captions).
// AquaPlay feature-detects each of them and takes its non-Tizen path.
import { SUPPORTED_KEYS } from './keys.ts';

interface AppMeta { id: string; version: string }

type Cb<T> = (v: T) => void;

export function createTizen(meta: AppMeta, exitApp: () => void) {
  const appInfo = { id: meta.id, packageId: meta.id.split('.')[0], name: 'AquaPlay IPTV', version: meta.version };
  const later = (fn: () => void) => setTimeout(fn, 0);
  return {
    tvinputdevice: {
      registerKey(): void {},            // webOS delivers every remote key to the app
      unregisterKey(): void {},
      registerKeyBatch(_k: string[], ok?: () => void): void { if (ok) later(ok); },
      getSupportedKeys: () => SUPPORTED_KEYS.slice(),
      getKey: (name: string) => SUPPORTED_KEYS.filter((k) => k.name === name)[0] || null,
    },
    application: {
      // Throws for any other app, as Tizen does: AquaPlay asks this way whether a Samsung app is installed.
      getAppInfo: (id?: string) => {
        if (id && id !== meta.id) throw Object.assign(new Error('NotFoundError'), { name: 'NotFoundError' });
        return appInfo;
      },
      getCurrentApplication: () => ({
        appInfo,
        exit: exitApp,
        hide: exitApp,
        getRequestedAppControl: () => ({ appControl: { operation: 'http://tizen.org/appcontrol/operation/default', data: [] } }),
      }),
      getAppsContext: (ok: Cb<unknown[]>) => later(() => ok([])),
    },
    systeminfo: {
      getCapability(key: string): string {
        // Report a current Tizen so no old-firmware (<5) workarounds kick in.
        if (/platform\.version$/.test(key)) return '9.0';
        if (/platform\.name$/.test(key)) return 'webOS';
        if (/build\.string$/.test(key)) return 'webOS';
        throw new Error('NotSupportedError');
      },
      getPropertyValue(_p: string, _ok: Cb<unknown>, fail?: Cb<Error>): void {
        if (fail) later(() => fail(new Error('NotSupportedError')));
      },
      // getAvailableMemory/getTotalMemory are omitted: AquaPlay then assumes plenty,
      // which matches webOS, where the system kills background apps instead.
    },
    websetting: {
      // A page cannot change its own User-Agent on webOS (see README, Known gaps).
      setUserAgentString(_ua: string, ok?: () => void): void { if (ok) later(ok); },
    },
  };
}
