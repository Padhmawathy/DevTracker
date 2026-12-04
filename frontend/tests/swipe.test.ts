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
  assert.equal(swipeStep(at(300, 400), at(200, 400, 1500), 390), 0);
  assert.equal(swipeStep(at(8, 400), at(200, 400, 200), 390), 0);
  assert.equal(swipeStep(at(385, 400), at(200, 400, 200), 390), 0);
});

test("a slow drag counts once it has gone far enough", () => {
  assert.equal(swipeStep(at(320, 400), at(60, 400, 1500), 390), 1);
});

test("a thumb that drifts after setting off sideways still swipes", () => {
  assert.equal(swipeStep(at(80, 250), at(230, 345, 300), 390), 0);
  assert.equal(swipeStep(at(80, 250), at(230, 345, 300), 390, true), -1);
});
