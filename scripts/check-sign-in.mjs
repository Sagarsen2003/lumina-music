import assert from "node:assert/strict";

// Check the public authorization redirect without following it or signing anyone in.
const base = new URL(process.argv[2] ?? "http://localhost:3000");
const endpoint = (path) => new URL(path, base);
const status = await fetch(endpoint("/api/auth/status"));
assert.equal(status.status, 200);
assert.equal((await status.json()).configured, true, "Configure Google sign-in first");

for (const query of ["", "?scope=openid%20email%20profile%20extra&access_type=offline&prompt=consent"]) {
  const csrf = await fetch(endpoint("/api/auth/csrf"));
  const { csrfToken } = await csrf.json();
  assert.ok(csrfToken);
  const cookie = csrf.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  const result = await fetch(endpoint("/api/auth/signin/google" + query), {
    method: "POST",
    redirect: "manual",
    headers: { cookie },
    body: new URLSearchParams({ csrfToken, callbackUrl: base.origin, json: "true" }),
  });
  assert.equal(result.status, 200);
  const redirect = new URL((await result.json()).url);
  assert.equal(redirect.origin, "https://accounts.google.com");
  const params = redirect.searchParams;
  assert.deepEqual(params.getAll("scope").join(" ").split(/\s+/).sort(), ["email", "openid", "profile"]);
  assert.equal(params.get("access_type"), "online");
  assert.equal(params.get("prompt"), "select_account");
  assert.equal(params.get("redirect_uri"), endpoint("/api/auth/callback/google").href);
  console.log(query ? "Legacy authorization overrides ignored" : "Google profile sign-in verified");
}
