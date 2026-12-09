import assert from "node:assert/strict";
import test from "node:test";
import { hostedHttpsOrigin, permissionDenied } from "../scripts/support/hosted-checks";

test("hosted negative access checks require a permission denial, never network or schema errors", () => {
  assert.equal(permissionDenied({ code: "42501" }), true);
  for (const error of [null, undefined, {}, { code: "42P01" }, { code: "PGRST202" }, { code: "" }]) {
    assert.equal(permissionDenied(error), false);
  }
});

test("staging endpoints must be public HTTPS origins without paths or credentials", () => {
  for (const value of ["https://trustlink-kzph.onrender.com", "https://staging.example.com/"]) {
    assert.equal(hostedHttpsOrigin(value), true, value);
  }
  for (const value of [undefined, "", "bad", "http://staging.example.com", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://x.localhost", "https://x.local", "https://10.0.0.1", "https://user:secret@staging.example.com", "https://staging.example.com/path", "https://staging.example.com/?key=value", "https://staging.example.com/#token"]) {
    assert.equal(hostedHttpsOrigin(value), false, String(value));
  }
});
