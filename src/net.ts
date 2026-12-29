// Every request the bridge makes goes through here.

interface Reply { url: string; text: string }
export type GetText = (url: string, timeout?: number, headers?: Record<string, string>) => Promise<Reply>;
export type GetBytes = (url: string, count: number) => Promise<Uint8Array>;

/** A whole text answer, and the address it finally came from. Rejects on an error status, with `status` set. */
export const getText: GetText = (url, timeout = 8000, headers = {}) => new Promise((ok, fail) => {
  const x = new XMLHttpRequest();
  x.open('GET', url, true);
  x.timeout = timeout;
  for (const name of Object.keys(headers)) x.setRequestHeader(name, headers[name]);
  x.onload = () => (x.status >= 200 && x.status < 300 ? ok({ url: x.responseURL || url, text: x.responseText }) : fail(Object.assign(new Error('HTTP ' + x.status), { status: x.status })));
  x.onerror = x.ontimeout = () => fail(new Error('network'));
  x.send();
});

/** The first `count` bytes, then the download stops: safe on an endless live stream. */
export const getBytes: GetBytes = async (url, count) => {
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  const out = new Uint8Array(count);
  let got = 0;
  try {
    const res = await fetch(url, { signal: ctl.signal });
    if (!res.ok || !res.body) throw new Error('HTTP ' + res.status);
    const reader = res.body.getReader();
    while (got < count) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, count - got);
      out.set(part, got); got += part.length;
    }
  } finally { clearTimeout(timer); ctl.abort(); }
  return out.subarray(0, got);
};
