import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeAltaText, parseAltaMarkdown } from "../client/src/pages/alta-markdown.ts";

const reading = `**Life Path:** 7 + 1 + 5 + 1 + 9 + 8 + 1 = 32 → 3 + 2 = 5
**Birthday (day‑vibration):** 15 → 1 + 5 = 6

So you’re a **5‑Life Path** with a **6 Birthday**.

**What that means**

- **5 Life Path** craves freedom, variety, and new experiences. You’re a natural explorer—whether it’s travel, ideas, or careers. Change energizes you, and you have a talent for turning information into action. Beware of scattering your focus; the lesson is to channel that curiosity into purposeful projects.

- **6 Birthday** adds a nurturing, responsibility‑oriented layer. You feel a pull toward caring for others, creating harmony at home, and building stable foundations. When you balance the 5’s wanderlust with the 6’s sense of duty, you become a charismatic mentor who inspires while keeping the ship steady.

If you want the full suite—Expression, Soul Urge, Personality, Maturity, any hidden‑passion or karmic‑lesson numbers—just drop your full birth name and I’ll calculate the rest. Or you can run everything instantly with our free numerology calculator at **/calculator** and download a tidy report. Either way, you’ve got a solid starting point for self‑discovery!`;

test("turns a labeled Alta reading into calculation and meaning tables", () => {
  const normalized = normalizeAltaText(reading);
  assert.match(normalized, /\| Number \| Calculation \| Result \|/);
  assert.match(normalized, /\| Life Path \| 7 \+ 1 \+ 5 \+ 1 \+ 9 \+ 8 \+ 1 = 32 → 3 \+ 2 \| 5 \|/);
  assert.match(normalized, /\| Birthday \(day-vibration\) \| 15 → 1 \+ 5 \| 6 \|/);
  assert.match(normalized, /\| Number \| Meaning \|/);
  assert.match(normalized, /\| 5 Life Path \| craves freedom/);
  assert.match(normalized, /\| 6 Birthday \| adds a nurturing/);
  assert.doesNotMatch(normalized, /\*\*Life Path:\*\*/);
  assert.doesNotMatch(normalized, /\*\*What that means\*\*/);

  const blocks = parseAltaMarkdown(reading);
  const tables = blocks.filter(block => block.type === "table");
  assert.equal(tables.length, 2);
  assert.equal(tables[0].rows.length, 2);
  assert.equal(tables[0].rows[0][2][0].value, "5");
  assert.equal(tables[1].rows.length, 2);

  const close = blocks.find(block => block.type === "p" && block.children.some(node => node.type === "link" && node.href === "/calculator"));
  assert.ok(close);
});

test("keeps an existing markdown table intact", () => {
  const markdown = `| Number | Calculation | Result |
| --- | --- | --- |
| Life Path | 1 + 9 + 9 + 0 | 1 |`;
  const blocks = parseAltaMarkdown(markdown);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "table");
  assert.equal(blocks[0].rows[0][0][0].value, "Life Path");
});
