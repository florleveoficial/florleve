import { assertEquals, assertRejects } from "jsr:@std/assert";
import { PaymentAttempt } from "../../apps/store/src/lib/payment-attempt.ts";
import { checkoutReference } from "../functions/_shared/orders-checkout.ts";
Deno.test("Attempts: technical retries, failed submits, changed payload, no sensitive persistence", async () => {
  const values = new Map<string,string>();
  const store = { getItem: (k:string) => values.get(k) ?? null, setItem: (k:string,v:string) => { values.set(k,v); } };
  const manager = new PaymentAttempt();
  const original = { cardToken: "fake-card-token", installments: 1, amount: 50, items: [1], payer: "fake-payer" };
  let key = await manager.key(store,"scope",original);
  assertEquals(await manager.key(store,"scope",original),key);
  assertEquals(await checkoutReference("user",key),await checkoutReference("user",await manager.key(store,"scope",original)));
  await assertRejects(() => manager.key(store,"scope",{...original,cardToken:"different"}));
  for (const payload of [{...original,cardToken:"different"},{...original,installments:2},{...original,amount:60},{...original,items:[2]},{...original,payer:"different"}]) {
    manager.finish(store,"scope",400,"PAYMENT_PROVIDER_ERROR");
    const next = await manager.key(store,"scope",payload);
    assertEquals(next === key,false);
    assertEquals(await checkoutReference("user",next) === await checkoutReference("user",key),false);
    key = next;
  }
  manager.finish(store,"scope",409,"IDEMPOTENCY_CONFLICT",true);
  const next = await manager.key(store,"scope",original);
  assertEquals(next === key,false);
  assertEquals(manager.enter(),true);
  assertEquals(manager.enter(),false);
  manager.leave();
  assertEquals(manager.enter(),true);
  assertEquals(JSON.stringify([...values]).includes("fake-card-token"),false);
  assertEquals(JSON.stringify([...values]).includes("fake-payer"),false);
  manager.finish(store,"scope",200);
  await assertRejects(() => manager.key(store,"scope",original));
});
Deno.test("Legacy key resolves with server instead of creating a blind new attempt", async () => {
  let value = "12345678-1234-4123-a123-123456789abc";
  const store = { getItem: () => value, setItem: (_k:string,v:string) => {value=v;} };
  const manager = new PaymentAttempt();
  assertEquals(await manager.key(store,"legacy",{}),"12345678-1234-4123-a123-123456789abc");
  manager.finish(store,"legacy",409,"IDEMPOTENCY_CONFLICT",false);
  await assertRejects(() => manager.key(store,"legacy",{ changed: true }));
});
