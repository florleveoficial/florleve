import { assertEquals } from "jsr:@std/assert";
import { ensureMercadoPagoDeviceScript, getMercadoPagoDeviceId } from "../../apps/store/src/lib/mercado-pago-device.ts";

class Script extends EventTarget {
  id = ""; src = ""; async = false;
  attributes: Record<string, string> = {};
  setAttribute(key: string, value: string) { this.attributes[key] = value; }
}
async function browser(test: (state: { source: { MP_DEVICE_SESSION_ID?: string }; scripts: Script[] }) => Promise<void>) {
  const oldWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const oldDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const source = {};
  const scripts: Script[] = [];
  const storage = { get() { throw new Error("Storage must not be accessed"); } };
  Object.defineProperties(source, { localStorage: storage, sessionStorage: storage });
  const document = {
    querySelector: () => scripts.find(s => s.src === "https://www.mercadopago.com/v2/security.js"),
    createElement: () => new Script(), head: { appendChild: (s: Script) => scripts.push(s) },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: source });
  Object.defineProperty(globalThis, "document", { configurable: true, value: document });
  try { await test({ source, scripts }); }
  finally {
    for (const [key, old] of [["window", oldWindow], ["document", oldDocument]] as const) {
      if (old) Object.defineProperty(globalThis, key, old);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
Deno.test("Device A: existing ID returns immediately without injection or storage", () => browser(async ({source, scripts}) => {
  source.MP_DEVICE_SESSION_ID = "unit-existing";
  assertEquals(await getMercadoPagoDeviceId(), "unit-existing");
  assertEquals(scripts.length, 0);
}));
Deno.test("Device B/D: inject once despite payment SDK; concurrent waits resolve after load", () => browser(async ({source, scripts}) => {
  const sdk = new Script(); sdk.src = "https://sdk.mercadopago.com/js/v2"; scripts.push(sdk);
  const first = getMercadoPagoDeviceId(200);
  const second = getMercadoPagoDeviceId(200);
  ensureMercadoPagoDeviceScript();
  assertEquals(first, second);
  assertEquals(scripts.length, 2);
  assertEquals(scripts[1].id, "florleve-mp-device-security");
  assertEquals(scripts[1].attributes.view, "checkout");
  scripts[1].dispatchEvent(new Event("load"));
  queueMicrotask(() => { source.MP_DEVICE_SESSION_ID = "unit-delayed"; });
  assertEquals(await first, "unit-delayed");
  assertEquals(await second, "unit-delayed");
}));
Deno.test("Device C: reuse script loaded before waiting without duplication", () => browser(async ({source, scripts}) => {
  const existing = new Script(); existing.src = "https://www.mercadopago.com/v2/security.js"; scripts.push(existing);
  existing.dispatchEvent(new Event("load"));
  const wait = getMercadoPagoDeviceId(200);
  queueMicrotask(() => { source.MP_DEVICE_SESSION_ID = "unit-preloaded"; });
  assertEquals(await wait, "unit-preloaded");
  assertEquals(scripts.length, 1);
}));
Deno.test("Device E/F: timeout is nonfatal, no storage or network calls, no reinjection", () => browser(async ({scripts}) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { throw new Error("No checkout/network request allowed"); };
  try {
    assertEquals(await getMercadoPagoDeviceId(5), undefined);
    assertEquals(await getMercadoPagoDeviceId(5), undefined);
    assertEquals(scripts.length, 1);
  } finally { globalThis.fetch = originalFetch; }
}));
Deno.test("Device script error resolves safely", () => browser(async ({scripts}) => {
  const wait = getMercadoPagoDeviceId(200);
  scripts[0].dispatchEvent(new Event("error"));
  assertEquals(await wait, undefined);
}));
