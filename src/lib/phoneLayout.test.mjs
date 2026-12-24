import test from "node:test";
import assert from "node:assert/strict";
import { splitTabs, tooLong, columnLabels } from "./phoneLayout.js";

const tabs = (n) => Array.from({ length: n }, (_, i) => ({ id: i }));
test("tabs that do not fit go behind More, never a single one", () => {
  assert.deepEqual([splitTabs(tabs(2)).shown.length, splitTabs(tabs(2)).rest.length], [2, 0]);
  assert.deepEqual([splitTabs(tabs(4)).shown.length, splitTabs(tabs(4)).rest.length], [4, 0]);
  assert.deepEqual([splitTabs(tabs(7)).shown.length, splitTabs(tabs(7)).rest.length], [3, 4]);
});
test("column names, also with a second header row", () => {
  assert.deepEqual(columnLabels([[{ text: "Order" }, { text: "COD" }]]), ["Order", "COD"]);
  // Order | Courier (2 columns: Fee, Tax) | Profit
  assert.deepEqual(columnLabels([[{ text: "Order", row: 2 }, { text: "Courier", col: 2 }, { text: "Profit", row: 2 }], [{ text: "Fee" }, { text: "Tax" }]]), ["Order", "Fee", "Tax", "Profit"]);
  assert.deepEqual(columnLabels([]), []);
});

test("a long value gets the whole row of its card", () => {
  assert.equal(tooLong("Shipping Fee", "Rs. 210.00"), false);
  assert.equal(tooLong("COD", "Rs. 1,850.00"), false);
  assert.equal(tooLong("Net Payable", "Rs. 439,404.00"), true);
  assert.equal(tooLong("Tracking No.", "PK-DEX00100200"), true);
  assert.equal(tooLong("City", "Khyber Pakhtunkhwa"), true);
});
