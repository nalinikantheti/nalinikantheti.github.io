import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { deliver, configured } from "../mail.js";
test("Gmail routes family messages once and Resend routes inquiries to the owner", async (t) => {
  const secret = "x".repeat(50);
  Object.assign(process.env, {
    EMAIL_FROM: "onboarding@resend.dev",
    ORIGIN: "https://example.org",
    RESEND_API_KEY: "fake",
    GMAIL_RELAY_URL: "https://script.google.com/macros/s/example/exec",
    GMAIL_RELAY_SECRET: "",
  });
  assert.equal(configured(), false);
  process.env.GMAIL_RELAY_SECRET = secret;
  assert.equal(configured(), true);
  const saved = {},
    messages = [];
  const relay = vm.runInNewContext(
    readFileSync(new URL("../GmailRelay.gs", import.meta.url), "utf8") +
      "\ndoPost",
    {
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k) => (k === "GMAIL_RELAY_SECRET" ? secret : saved[k]),
          setProperty: (k, v) => (saved[k] = v),
          getProperties: () => saved,
        }),
      },
      Utilities: {
        Charset: { UTF_8: "utf8" },
        computeHmacSha256Signature: (p, k) =>
          createHmac("sha256", k).update(p).digest(),
        base64Encode: (b) => b.toString("base64"),
      },
      LockService: {
        getScriptLock: () => ({ waitLock() {}, releaseLock() {} }),
      },
      MailApp: { sendEmail: (m) => messages.push(m) },
      ContentService: {
        MimeType: {},
        createTextOutput: (s) => ({ setMimeType: () => s }),
      },
    },
  );
  const q = async () => {};
  const m = {
    id: randomUUID(),
    email: "student@example.org",
    subject: "Session",
    body: "Hello ✳",
    kind: "update",
  };
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    if (url === "https://api.resend.com/emails") {
      assert.deepEqual(JSON.parse(body).to, ["nalinisnerds@gmail.com"]);
      return Response.json({ id: "test" });
    }
    assert.equal(url, process.env.GMAIL_RELAY_URL);
    assert.throws(
      () => relay({ postData: { contents: body.replace("student", "other") } }),
      /Denied/,
    );
    return new Response(relay({ postData: { contents: body } }));
  });
  for (let i = 0; i < 2; i++)
    assert.equal(await deliver(q, m, false), "Accepted");
  assert.equal(
    await deliver(q, { ...m, id: randomUUID(), kind: "inquiry" }, false),
    "Accepted",
  );
  assert.deepEqual(
    messages.map((x) => x.to),
    [m.email],
  );
});
