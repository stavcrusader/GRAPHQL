import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AuthenticationError, fetchUser, graphql, signIn } from "../src/api.js";
import { clearSession, readSession, saveSession, tokenExpiry } from "../src/session.js";

const originalFetch = globalThis.fetch;
const token = `header.${Buffer.from(JSON.stringify({ exp: 2000000000 })).toString("base64url")}.signature`;
afterEach(() => { globalThis.fetch = originalFetch; clearSession(); delete globalThis.sessionStorage; });

test("username and email use Basic authentication with UTF-8 credentials", async () => {
  for (const identifier of ["student", "student@example.com"]) {
    globalThis.fetch = async (url, options) => {
      assert.equal(url, "https://platform.zone01.gr/api/auth/signin");
      assert.equal(options.method, "POST");
      assert.equal(Buffer.from(options.headers.Authorization.slice(6), "base64").toString(), `${identifier}:päss:word`);
      return Response.json(token);
    };
    assert.equal(await signIn(identifier, "päss:word"), token);
  }
});

test("invalid credentials produce a helpful authentication error", async () => {
  globalThis.fetch = async () => new Response("", { status: 401 });
  await assert.rejects(signIn("student", "wrong"), { name: "Error", message: "Incorrect username/email or password." });
});

test("profile requests use Bearer authentication and return the user", async () => {
  const user = { id: 42, login: "student", auditRatio: 1.61, totalUp: 1680871, totalDown: 1041895 };
  globalThis.fetch = async (url, options) => {
    assert.equal(url, "https://platform.zone01.gr/api/graphql-engine/v1/graphql");
    assert.equal(options.headers.Authorization, `Bearer ${token}`);
    assert.match(JSON.parse(options.body).query, /\buser\s*\{\s*id\s+login\s+auditRatio\s+totalUp\s+totalDown\s*\}/);
    return Response.json({ data: { user: [user] } });
  };
  assert.deepEqual(await fetchUser(token), user);
});

test("HTTP and GraphQL authentication failures invalidate the session", async () => {
  for (const response of [new Response("", { status: 403 }), Response.json({ errors: [{ extensions: { code: "invalid-jwt" } }] })]) {
    globalThis.fetch = async () => response;
    await assert.rejects(fetchUser(token), AuthenticationError);
  }
});

test("network, malformed, empty and GraphQL error responses are handled", async () => {
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(fetchUser(token), /Check your connection/);
  for (const response of [new Response("not json"), Response.json({ data: { user: [] } }), Response.json({ errors: [{ message: "bad query" }] })]) {
    globalThis.fetch = async () => response;
    await assert.rejects(fetchUser(token));
  }
  globalThis.fetch = async () => Response.json({ unexpected: true });
  await assert.rejects(signIn("student", "password"), /valid session/);
});

test("GraphQL variables are sent with the query", async () => {
  globalThis.fetch = async (_, options) => {
    assert.deepEqual(JSON.parse(options.body).variables, { id: 42 });
    return Response.json({ data: { user: [] } });
  };
  await graphql(token, "query Example { user { id } }", { id: 42 });
});

test("session persistence, clearing and token expiry", () => {
  const storage = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  saveSession(token);
  assert.equal(readSession(), token);
  assert.equal(storage.size, 1);
  assert.equal(tokenExpiry(token), 2000000000000);
  assert.equal(tokenExpiry("invalid"), 0);
  assert.equal(tokenExpiry("header.e30.signature"), 0);
  clearSession();
  assert.equal(readSession(), null);
  assert.equal(storage.size, 0);
});

test("blocked browser storage falls back to memory", () => {
  globalThis.sessionStorage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
    removeItem() { throw new Error("blocked"); },
  };
  saveSession(token);
  assert.equal(readSession(), token);
  clearSession();
  assert.equal(readSession(), null);
});
