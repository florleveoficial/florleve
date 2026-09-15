import { assertEquals } from "jsr:@std/assert";
import { getEffectivePayerEmail, getEffectiveCardPayer } from "../../apps/store/src/lib/mercado-pago-payer.ts";
const normal = "normal@example.invalid";
const sandbox = "test@testuser.com";
Deno.test("Sandbox payer requires DEV, exact loopback host and nonempty setting", () => {
  for (const hostname of ["localhost", "127.0.0.1"]) {
    assertEquals(getEffectivePayerEmail(normal, {dev:true,hostname,sandboxEmail:sandbox}), sandbox);
    assertEquals(getEffectivePayerEmail(normal, {dev:false,hostname,sandboxEmail:sandbox}), normal);
    assertEquals(getEffectivePayerEmail(normal, {dev:true,hostname}), normal);
    assertEquals(getEffectivePayerEmail(normal, {dev:true,hostname,sandboxEmail:"  "}), normal);
  }
  for (const hostname of ["florleve.com.br", "www.florleve.com.br", "localhost.example", ""]) {
    assertEquals(getEffectivePayerEmail(normal, {dev:true,hostname,sandboxEmail:sandbox}), normal);
  }
});
Deno.test("Brick, customer request and card payer fallback share sandbox email without mutating source", () => {
  const context = {dev:true,hostname:"localhost",sandboxEmail:sandbox};
  const form = Object.freeze({email:normal});
  const payer = Object.freeze({email:normal,identification:{type:"CPF",number:"unit-only"}});
  const brickEmail = getEffectivePayerEmail(form.email, context);
  const requestEmail = getEffectivePayerEmail(form.email, context);
  const card = getEffectiveCardPayer(form.email,payer,context);
  assertEquals(brickEmail, sandbox);
  assertEquals(requestEmail, brickEmail);
  assertEquals(card?.email, brickEmail);
  assertEquals(getEffectiveCardPayer(form.email,undefined,context)?.email, brickEmail);
  assertEquals(form.email, normal);
  assertEquals(payer.email, normal);
  assertEquals(getEffectiveCardPayer(form.email,payer,{...context,dev:false}), payer);
});
