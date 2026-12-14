import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import express from "express";
import { registerGroqFeatureRoutes } from "../server/groq-features.ts";
import { registerAltaRoutes } from "../server/alta.ts";

const originalDirectory = process.cwd();
const temp = mkdtempSync(join(tmpdir(), "bc-groq-test-"));
const app = express();
const provider = express();
const servers = [];
const requests = [];
const replies = [];
const model = "openai/gpt-oss-120b";
const vision = "qwen/qwen3.8-27b";
const admin = { "x-admin-token": "synthetic-test-token" };
const chat = { messages: [{ role: "user", content: "A test message" }] };
const agentPath = "/api/admin/alta-agent/chat";
let origin;
let db;

async function listen(application) {
  const server = application.listen(0, "127.0.0.1");
  servers.push(server);
  await once(server, "listening");
  return "http://127.0.0.1:" + server.address().port;
}

function answer(content, finish = "stop") {
  const text = typeof content === "string" ? content : JSON.stringify(content);
  return { choices: [{ message: { role: "assistant", content: text }, finish_reason: finish }] };
}

function tool(name, args) {
  return {
    choices: [{
      finish_reason: "tool_calls",
      message: {
        role: "assistant",
        content: null,
        tool_calls: [{
          id: "test-call",
          type: "function",
          function: { name, arguments: JSON.stringify(args) },
        }],
      },
    }],
  };
}

function post(path, body, headers = {}) {
  const multipart = body instanceof FormData;
  return fetch(origin + path, {
    method: "POST",
    headers: multipart ? headers : { ...headers, "content-type": "application/json" },
    body: multipart ? body : JSON.stringify(body),
  });
}

function checkSchema(node) {
  if (node.type === "object") {
    assert.equal(node.additionalProperties, false);
    assert.deepEqual(node.required, Object.keys(node.properties));
    Object.values(node.properties).forEach(checkSchema);
  }
  if (node.type === "array") checkSchema(node.items);
}

function assertModel(request, expected = model) {
  assert.equal(request.model, expected);
  assert.ok(request.max_completion_tokens > 0);
  assert.equal(request.max_tokens, undefined);
}

function fakeOrder() {
  const notes = JSON.stringify([{ fullName: "Test Person", birthDate: "1990-04-10" }]);
  return db.prepare(
    "INSERT INTO orders (customer_email, customer_name, items, total, status, order_type, customer_notes) VALUES (?, ?, ?, ?, ?, ?, ?)",
  ).run("test@example.invalid", "Test Person", "[]", 55, "paid", "service", notes).lastInsertRowid;
}

function order(id) {
  return db.prepare("SELECT status, generated_report FROM orders WHERE id = ?").get(id);
}

before(async () => {
  // Database initialization uses the working directory. Isolate it before loading admin modules.
  process.chdir(temp);
  process.env.ADMIN_PASSWORD = admin["x-admin-token"];
  process.env.GROQ_API_KEY = "synthetic-key";
  provider.use(express.json({ limit: "16mb" }));
  provider.post("/openai/v1/chat/completions", (req, res) => {
    requests.push(req.body);
    const response = replies.shift();
    if (!response) return res.status(400).json({ error: { message: "Unexpected request" } });
    if (response.status) return res.status(response.status).json({ error: { message: "Private input" } });
    if (req.body.stream) {
      res.set("Content-Type", "text/event-stream");
      for (const content of response.tokens) {
        const chunk = { choices: [{ index: 0, delta: { content } }] };
        res.write("data: " + JSON.stringify(chunk) + "\n\n");
      }
      return res.end("data: [DONE]\n\n");
    }
    res.json(response);
  });
  process.env.GROQ_BASE_URL = await listen(provider);
  const { rawDb } = await import("../server/db.ts");
  db = rawDb;
  const { registerAdminAltaRoutes } = await import("../server/admin-alta.ts");
  const { registerAltaAgentRoutes } = await import("../server/alta-agent.ts");
  app.use(express.json());
  registerGroqFeatureRoutes(app);
  registerAltaRoutes(app);
  registerAdminAltaRoutes(app);
  registerAltaAgentRoutes(app);
  origin = await listen(app);
});

beforeEach(() => {
  requests.length = replies.length = 0;
  delete process.env.GROQ_TEXT_MODEL;
  delete process.env.GROQ_VISION_MODEL;
});

after(async () => {
  await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  db?.close();
  process.chdir(originalDirectory);
  rmSync(temp, { force: true, recursive: true });
});

const crystal = {
  name: "Quartz", scientificName: "Quartz", confidence: 77,
  geological: { hardness: "7", crystalSystem: "Trigonal", composition: "Silica", formation: "Veins", locations: ["Brazil"] },
  metaphysical: {
    chakras: ["Crown"], element: "Earth", zodiac: ["All"], vibration: 1,
    properties: ["Clarity"], healingUses: "Folklore", emotionalUses: "Reflection", spiritualUses: "Meditation",
  },
  sacredStories: { biblical: "None", mythology: "Ice", cultural: "Decorative", folklore: "Varied" },
  careGuide: { cleansing: ["Water"], charging: ["Light"], avoid: ["Heat"], pairsWith: ["Jasper"] },
  marketValue: {
    priceRange: "Varies", rarity: "Common", collectibility: "Varies",
    factors: ["Clarity"], investmentNotes: "No guarantee",
  },
  numerologyLink: { number: 1, reason: "Tradition" }, funFact: "Common mineral",
};
const prompt = { prompt: "What changed?", followUp: "How?", affirmation: "I can learn.", category: "reflection" };
const question = { question: "Choose A", options: ["A", "B", "C", "D"], correctIndex: 0, explanation: "First" };
const passage = { voice: "Observer", text: "Pause.", resonance: "Quiet", journalPrompt: "What did you notice?" };
const salve = {
  oils: [{ name: "Lavender", benefits: ["Scent"] }],
  crystals: [{ name: "Quartz", benefits: ["Decoration"] }],
  frequency: { name: "Tone", hz: "440", description: "A note" },
  recipe: { name: "Sample", ingredients: ["Wax"], instructions: ["Example step"] },
  summary: "Example",
};

for (const [path, body, expected] of [
  ["/api/crystal/identify", { description: "Clear stone" }, crystal],
  ["/api/journal/generate", { theme: "growth", mood: "Curious" }, { prompts: Array(7).fill(prompt) }],
  ["/api/quiz/generate", { topic: "Symbols", questionCount: 3 }, {
    title: "Quiz", description: "Practice", questions: Array(3).fill(question),
  }],
  ["/api/transform/rewrite", { belief: "I cannot" }, {
    rewrite: "I can try", explanation: "Start small", affirmation: "Try", practice: "Reflect",
  }],
  ["/api/salve/recommend", { answers: { mood: "calm" } }, salve],
  ["/api/healing-thread/generate", { theme: "Rest" }, { title: "Rest", passages: Array(5).fill(passage) }],
]) {
  test(path + " returns the shape used by the page", async () => {
    replies.push(answer(expected));
    const response = await post(path, body);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
    assertModel(requests[0]);
    const config = requests[0].response_format;
    assert.equal(config.type, "json_schema");
    assert.equal(config.json_schema.strict, true);
    checkSchema(config.json_schema.schema);
  });
}

for (const [path, body] of [
  ["/api/worksheets/generate", { type: "quiz", topic: "Words", questionCount: 4 }],
  ["/api/creator/generate", { contentType: "blog", topic: "Meaning" }],
  ["/api/transform/insight", { topic: "Life" }],
]) {
  test(path + " returns plain content", async () => {
    replies.push(answer("Generated text"));
    const response = await post(path, body);
    assert.deepEqual(await response.json(), { content: "Generated text" });
    assertModel(requests[0]);
  });
}

function photo() {
  const form = new FormData();
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=", "base64");
  form.append("image", new Blob([pixel], { type: "image/png" }), "test.png");
  return form;
}

test("a crystal photo uses the vision model and a data URL", async () => {
  replies.push(answer(crystal));
  const result = await post("/api/crystal/identify", photo());
  assert.deepEqual(await result.json(), crystal);
  assertModel(requests[0], vision);
  assert.match(requests[0].messages[0].content[1].image_url.url, /^data:image\/png;base64,/);
});

test("a missing crystal description and photo is rejected before generation", async () => {
  assert.equal((await post("/api/crystal/identify", {})).status, 400);
  assert.equal(requests.length, 0);
});

test("invalid quiz answers cannot reach the client", async () => {
  replies.push(answer({ title: "Quiz", description: "Check", questions: [{ ...question, correctIndex: 4 }] }));
  const response = await post("/api/quiz/generate", { topic: "Words" });
  assert.equal(response.status, 502);
});

test("stories are available even when expansion fails", async () => {
  const { stories } = await (await fetch(origin + "/api/stories")).json();
  const url = origin + "/api/stories/" + stories[0].slug;
  replies.push(answer("Longer story"), { status: 503 });
  assert.equal((await (await fetch(url)).json()).expanded, "Longer story");
  assertModel(requests[0]);
  assert.deepEqual(await (await fetch(url)).json(), { ...stories[0], expanded: null });
});

test("Alta returns streamed text, completion marker and active model", async () => {
  const status = await (await fetch(origin + "/api/alta/status")).json();
  assert.deepEqual(status, { connected: true, model });
  replies.push({ tokens: ["Test ", "answer"] });
  const response = await post("/api/alta/chat", chat);
  const stream = await response.text();
  assert.equal(stream, 'data: {"content":"Test "}\n\ndata: {"content":"answer"}\n\ndata: [DONE]\n\n');
  assertModel(requests[0]);
});

test("an early chat provider failure returns safe JSON", async () => {
  replies.push({ status: 429 });
  const response = await post("/api/alta/chat", chat);
  assert.equal(response.status, 503);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.doesNotMatch(await response.text(), /Private input/);
});

test("admin checks run before any Groq call", async () => {
  assert.equal((await post(agentPath, chat)).status, 401);
  assert.equal((await post("/api/admin/generate-report", { orderId: 1 })).status, 401);
  assert.equal(requests.length, 0);
});

test("only a complete report can finish a test order", async () => {
  const orderId = fakeOrder();
  replies.push(answer("Cut short", "length"), answer("<p>Finished test report</p>"));
  const path = "/api/admin/generate-report";
  assert.equal((await post(path, { orderId }, admin)).status, 502);
  assert.deepEqual(order(orderId), { status: "paid", generated_report: null });
  const result = await (await post(path, { orderId }, admin)).json();
  assert.equal(result.success, true);
  assert.equal(order(orderId).status, "completed");
  assert.match(order(orderId).generated_report, /Finished test report/);
  requests.forEach(request => assertModel(request));
});

test("agent tool calls, nested report and final stream all use the shared text model", async () => {
  const orderId = fakeOrder();
  replies.push(
    tool("generate_report", { orderId }),
    answer("<p>Agent test report</p>"),
    answer("Done"),
    { tokens: ["Completed"] },
  );
  const response = await post(agentPath, chat, admin);
  const stream = await response.text();
  assert.match(stream, /"type":"action"/);
  assert.match(stream, /"content":"Completed"/);
  assert.match(stream, /\[DONE\]/);
  assert.equal(order(orderId).status, "completed");
  assert.match(order(orderId).generated_report, /Agent test report/);
  assert.equal(requests.length, 4);
  requests.forEach(request => assertModel(request));
  assert.equal(requests[0].parallel_tool_calls, false);
  assert.equal(requests[2].messages.at(-1).role, "tool");
});

test("text and vision overrides are independent and reflected in status", async () => {
  process.env.GROQ_TEXT_MODEL = " openai/gpt-oss-20b ";
  process.env.GROQ_VISION_MODEL = "test-vision";
  replies.push(answer("Result"), answer(crystal));
  const status = await (await fetch(origin + "/api/alta/status")).json();
  assert.equal(status.model, "openai/gpt-oss-20b");
  await post("/api/transform/insight", { topic: "Focus" });
  await post("/api/crystal/identify", photo());
  assertModel(requests[0], status.model);
  assertModel(requests[1], "test-vision");
});

test("the agent rejects bad product prices and stores numeric prices", async () => {
  const product = { name: "Example", category: "other", description: "Test item" };
  for (const price of [-1, 15.25]) {
    replies.push(
      tool("create_product", { ...product, price }),
      answer("Result"),
      { tokens: ["Finished"] },
    );
    const stream = await (await post(agentPath, chat, admin)).text();
    assert.match(stream, price < 0 ? /"success":false/ : /"success":true/);
  }
  const rows = db.prepare("SELECT price FROM products WHERE name = ?").all(product.name);
  assert.deepEqual(rows, [{ price: 15.25 }]);
});

test("provider access errors never complete an agent report", async () => {
  const orderId = fakeOrder();
  replies.push(
    tool("generate_report", { orderId }),
    { status: 403 },
    answer("Cannot complete"),
    { tokens: ["Unavailable"] },
  );
  const stream = await (await post(agentPath, chat, admin)).text();
  assert.doesNotMatch(stream, /Private input/);
  assert.match(stream, /"success":false/);
  assert.deepEqual(order(orderId), { status: "paid", generated_report: null });
});

test("a model override reaches chat, Mirror, reports, and agent calls", async () => {
  const alternate = "openai/gpt-oss-20b";
  process.env.GROQ_TEXT_MODEL = alternate;
  replies.push(
    { tokens: ["Response"] },
    answer({ psychological: "A", spiritual: "B", personalMessage: "C", suggestion: "D" }),
    answer("<p>Report</p>"),
    answer("Response"),
    { tokens: ["Response"] },
  );
  const calls = [
    ["/api/alta/chat", chat],
    ["/api/mirror/analyze", { type: "symbol", content: "Example" }],
    ["/api/admin/generate-report", { orderId: fakeOrder() }, admin],
    [agentPath, chat, admin],
  ];
  for (const args of calls) {
    const response = await post(...args);
    assert.equal(response.status, 200);
    await response.text();
  }
  assert.equal(requests.length, 5);
  requests.forEach(request => assertModel(request, alternate));
});
