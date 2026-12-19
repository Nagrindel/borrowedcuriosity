import assert from "node:assert/strict";
import { once } from "node:events";
import { after, before, beforeEach, test } from "node:test";
import express from "express";
import { registerGroqFeatureRoutes } from "../server/groq-features.ts";

const previousKey = process.env.GROQ_API_KEY;
const previousUrl = process.env.GROQ_BASE_URL;
const originalError = console.error;
const provider = express();
const app = express();
const servers = [];
const privateInput = "Synthetic test text with a distinctive private marker for the journal.";
const journal = {
  patterns: ["Planning ahead"],
  emotionalThemes: ["Curiosity"],
  insight: "You describe a recurring habit of planning.",
  followUpQuestion: "What would you try next?",
};
const symbol = {
  psychological: "A possible shift in perspective.",
  spiritual: "A possible invitation to reflect.",
  personalMessage: "Consider what feels new.",
  suggestion: "Write about the image.",
};
let endpoint;
let upstream;
let requests;
let logs;

async function listen(application) {
  const server = application.listen(0, "127.0.0.1");
  servers.push(server);
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

function completion(value, reason = "stop") {
  const content = typeof value === "string" ? value : JSON.stringify(value);
  return {
    status: 200,
    body: { choices: [{ finish_reason: reason, message: { role: "assistant", content } }] },
  };
}

async function analyze(body) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const result = await response.json();
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.ok(!JSON.stringify([result, logs]).includes(privateInput));
  return { status: response.status, result };
}

before(async () => {
  // Keep all provider traffic on the loopback interface with a synthetic key.
  process.env.GROQ_API_KEY = "test-only";
  delete process.env.GROQ_TEXT_MODEL;
  provider.use(express.json());
  provider.post("/openai/v1/chat/completions", (req, res) => {
    requests.push(req.body);
    res.status(upstream.status).json(upstream.body);
  });
  process.env.GROQ_BASE_URL = await listen(provider);
  app.use(express.json());
  registerGroqFeatureRoutes(app);
  endpoint = (await listen(app)) + "/api/mirror/analyze";
  console.error = (...args) => logs.push(args);
});

beforeEach(() => {
  requests = [];
  logs = [];
  upstream = completion(journal);
});

after(async () => {
  console.error = originalError;
  if (previousKey === undefined) delete process.env.GROQ_API_KEY;
  else process.env.GROQ_API_KEY = previousKey;
  if (previousUrl === undefined) delete process.env.GROQ_BASE_URL;
  else process.env.GROQ_BASE_URL = previousUrl;
  await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
});

test("missing provider configuration returns 503 before making a request", async () => {
  delete process.env.GROQ_API_KEY;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "journal", content: privateInput }),
    });
    assert.equal(response.status, 503);
    assert.ok(!(await response.text()).includes("GROQ_API_KEY"));
    assert.equal(requests.length, 0);
  } finally {
    process.env.GROQ_API_KEY = "test-only";
  }
});

for (const [type, expected] of Object.entries({ journal, symbol })) {
  test(type + " requests strict JSON and returns the fields used by the page", async () => {
    upstream = completion(expected);
    const { status, result } = await analyze({ type, content: privateInput });
    assert.equal(status, 200);
    assert.deepEqual(result, expected);
    assert.equal(requests.length, 1);
    const request = requests[0];
    assert.equal(request.model, "openai/gpt-oss-120b");
    assert.equal(request.messages[1].content, privateInput);
    assert.equal(request.response_format.type, "json_schema");
    const { strict, schema } = request.response_format.json_schema;
    assert.equal(strict, true);
    assert.equal(schema.additionalProperties, false);
    assert.deepEqual(schema.required.sort(), Object.keys(expected).sort());
    assert.deepEqual(Object.keys(schema.properties).sort(), Object.keys(expected).sort());
  });
}

for (const [label, input] of [
  ["unknown analysis", { type: "other", content: privateInput }],
  ["empty content", { type: "journal", content: "  " }],
  ["non-text content", { type: "symbol", content: {} }],
]) {
  test(label + " is rejected locally", async () => {
    assert.equal((await analyze(input)).status, 400);
    assert.equal(requests.length, 0);
  });
}

for (const [label, reply, stage] of [
  ["invalid JSON", completion("broken " + privateInput), "json"],
  ["truncated answer", completion(journal, "length"), "completion"],
  ["missing choice", { status: 200, body: { choices: [] } }, "completion"],
  ["old journal fields", completion({ patterns: ["x"], themes: ["y"], insight: "a", question: "b" }), "validation"],
  ["empty list", completion({ ...journal, patterns: [] }), "validation"],
  ["invalid list item", completion({ ...journal, emotionalThemes: [null] }), "validation"],
]) {
  test(label + " returns 502 without exposing content", async () => {
    upstream = reply;
    const response = await analyze({ type: "journal", content: privateInput });
    assert.equal(response.status, 502);
    assert.equal(logs[0][1].stage, stage);
  });
}

for (const [code, expected] of [[400, 502], [401, 502], [403, 502], [408, 504], [429, 503], [503, 503]]) {
  test("upstream " + code + " is logged safely and maps to " + expected, async () => {
    upstream = { status: code, body: { error: { message: privateInput, code: "test_error" } } };
    assert.equal((await analyze({ type: "symbol", content: privateInput })).status, expected);
    assert.equal(requests.length, 1);
    assert.equal(logs[0][1].upstreamStatus, code);
  });
}

test("model retirement is identifiable without recording the provider message", async () => {
  upstream = {
    status: 400,
    body: { error: { message: privateInput, code: "model_decommissioned" } },
  };
  const response = await analyze({ type: "journal", content: privateInput });
  assert.equal(response.status, 502);
  assert.equal(logs[0][1].modelUnavailable, true);
});
