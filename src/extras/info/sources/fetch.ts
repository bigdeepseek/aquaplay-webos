// How the lookup services are asked: JSON, once more after a pause when a service is busy.
import { getText } from '../../../net.ts';
import type { Fetch } from './source.ts';

declare const __AQUAPLAY_VERSION__: string;
const TIMEOUT = 12000, BUSY = 429, PAUSE = 1500;
// Wikimedia asks API clients to identify themselves; browsers use Api-User-Agent.
const headers = (url: string): Record<string, string> => (/^https:\/\/[a-z.]*wiki(data|pedia)\.org\//.test(url)
  ? { 'Api-User-Agent': `AquaPlay-webOS/${__AQUAPLAY_VERSION__} (IPTV player info lookup)` } : {});

export const getJson: Fetch = async (url) => {
  const once = async (): Promise<unknown> => JSON.parse((await getText(url, TIMEOUT, headers(url))).text);
  return once().catch(async (e: { status?: number }) => {
    if (e.status !== BUSY) throw e;
    await new Promise((r) => setTimeout(r, PAUSE));
    return once();
  });
};
