import test from "node:test";
import assert from "node:assert/strict";
import { kindOf, keyOf, keepable, userOf } from "./instantRules.js";

const k = (method, path, page = "/returns", sinceStart = 60000) => kindOf({ method, path, page, sinceStart });

test("a page's own reads come from the phone first", () => {
  assert.equal(k("GET", "/returns-list"), "page");
  assert.equal(k("POST", "/profit/data", "/pnl"), "page");
  assert.equal(k("GET", "/sb/rest/v1/suppliers", "/ledger"), "page");
  assert.equal(k("GET", "/sb/rest/v1/order_statuses", "/finance-statement"), "page");
  assert.equal(k("POST", "/nex/state", "/courier-connect"), "page");
});
test("forms and pages with their own copy always ask the server", () => {
  for (const page of ["/settings", "/settings/checkout", "/theme-editor", "/orders", "/courier", "/home", "/ads"]) assert.equal(k("GET", "/sb/rest/v1/suppliers", page), "", page);
  assert.equal(k("GET", "/get-general-settings", "/online-store"), "");
  assert.equal(k("GET", "/get-checkout-settings", "/returns"), "");
  // the app itself reads these on Profit / Loss
  assert.equal(k("GET", "/sb/rest/v1/order_statuses", "/pnl"), "");
  assert.equal(k("POST", "/nex/state", "/pnl"), "");
});
test("the app's start: account and stores, only in the first seconds", () => {
  assert.equal(k("GET", "/sb/rest/v1/profiles", "/orders", 900), "boot");
  assert.equal(k("GET", "/sb/rest/v1/user_stores", "/home", 900), "boot");
  assert.equal(k("GET", "/sb/rest/v1/profiles", "/orders", 20000), "");
});
test("anything that changes data is a write", () => {
  for (const p of ["/dex-book-order", "/save-payment-settings", "/supplier-transaction/7", "/create-order", "/nex/toggle", "/mk/order", "/meta-am/create", "/publish-store-theme", "/sb/rest/v1/suppliers", "/sb/rest/v1/order_statuses", "/sb/rest/v1/rpc/append_order_remark"]) assert.equal(k("POST", p), "write", p);
  assert.equal(k("DELETE", "/sb/rest/v1/product_costs"), "write");
  assert.equal(k("PATCH", "/sb/rest/v1/stores"), "write");
  for (const p of ["/orders-page", "/sb/rest/v1/dev_monitoring_log", "/sb/auth/v1/token", "/push/register", "/meta-am/get", "/billing/state", "/sb/rest/v1/rpc/get_store_stats"]) assert.equal(k("POST", p), "", p);
});
test("one key per user, question and shape", () => {
  const a = { user: "u1", method: "GET", path: "/x", search: "?store_id=1" };
  assert.notEqual(keyOf(a), keyOf({ ...a, user: "u2" }));
  assert.notEqual(keyOf(a), keyOf({ ...a, search: "?store_id=2" }));
  assert.notEqual(keyOf(a), keyOf({ ...a, accept: "application/vnd.pgrst.object+json" }));
  assert.notEqual(keyOf({ ...a, body: '{"store_id":"1"}' }), keyOf({ ...a, body: '{"store_id":"2"}' }));
});
test("errors and half answers are not saved", () => {
  assert.equal(keepable(200, '{"returns":[]}'), true);
  assert.equal(keepable(200, '{"orders":[],"error":null}'), true);
  assert.equal(keepable(500, "{}"), false);
  assert.equal(keepable(200, '{"error":"Unauthorized"}'), false);
  assert.equal(keepable(200, '{"orders":[1],"ads":{"complete":false}}'), false);
  assert.equal(keepable(200, "x".repeat(1500001)), false);
});
test("the user comes from the login token", () => {
  assert.equal(userOf(`Bearer h.${Buffer.from('{"sub":"abc"}').toString("base64url")}.s`), "abc");
  assert.equal(userOf("Bearer nonsense"), "");
});
