import { test } from "node:test";
import assert from "node:assert/strict";
import { swipeStep } from "../src/lib/swipe.ts";

const at = (x: number, y: number, time = 0) => ({ x, y, time });

test("a quick sideways swipe moves one section", () => {
  assert.equal(swipeStep(at(300, 400), at(180, 415, 200), 390), 1);
  assert.equal(swipeStep(at(80, 400), at(220, 390, 200), 390), -1);
});

test("scrolling, taps, slow drags and edge gestures are ignored", () => {
  assert.equal(swipeStep(at(200, 600), at(120, 300, 200), 390), 0);
  assert.equal(swipeStep(at(200, 400), at(170, 400, 100), 390), 0);
  assert.equal(swipeStep(at(300, 400), at(100, 400, 1500), 390), 0);
  assert.equal(swipeStep(at(8, 400), at(200, 400, 200), 390), 0);
  assert.equal(swipeStep(at(385, 400), at(200, 400, 200), 390), 0);
});
