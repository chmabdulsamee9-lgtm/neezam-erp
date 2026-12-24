import test from "node:test";
import assert from "node:assert/strict";
import { loginErrorKind, loginErrorText } from "./loginError.js";

test("only the login server's own answer means a wrong password", () => {
  assert.equal(loginErrorKind({ status: 400, code: "invalid_credentials" }), "wrong");
  assert.equal(loginErrorKind({ status: 400 }), "wrong");
  assert.equal(loginErrorKind({ status: 429, code: "over_request_rate_limit" }), "busy");
  for (const e of [{ status: 0, name: "AuthRetryableFetchError" }, { status: 429 }, { status: 502 }, new TypeError("Failed to fetch"), {}]) assert.equal(loginErrorKind(e), "server");
  assert.match(loginErrorText({ status: 0 }), /password galat nahi/);
  assert.match(loginErrorText({ status: 0 }, "en"), /not about your password/);
});
