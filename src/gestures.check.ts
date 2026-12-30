// Dev-only checks for the gesture reducer (not imported by the app). Run: node src/gestures.check.ts
import { IDLE, reduce, pinchFrame, type GestureEvent, type GestureState, type GestureEffect } from "./gestures.ts";

let failures = 0;
function check(name: string, cond: boolean) {
  if (!cond) {
    failures++;
    console.error(`FAIL ${name}`);
  }
}
function run(events: GestureEvent[], from: GestureState = IDLE): { state: GestureState; effects: GestureEffect[][] } {
  let state = from;
  const effects: GestureEffect[][] = [];
  for (const ev of events) {
    const t = reduce(state, ev);
    state = t.state;
    effects.push(t.effects);
  }
  return { state, effects };
}
const touch = (pointerId: number, target: "block" | "handle" | "canvas" = "block"): GestureEvent =>
  ({ type: "down", pointerId, target, pointerType: "touch", button: 0 });
const mouse = (target: "block" | "handle" | "canvas", button = 0, space = false): GestureEvent =>
  ({ type: "down", pointerId: 1, target, pointerType: "mouse", button, space });

// Starting states
check("block → drag", run([touch(1)]).state.kind === "block-drag");
check("handle → resize", run([touch(1, "handle")]).state.kind === "block-resize");
check("touch on empty → pan", run([touch(1, "canvas")]).state.kind === "canvas-pan");
check("mouse on empty → tap, stays idle", (() => {
  const r = run([mouse("canvas")]);
  return r.state.kind === "idle" && r.effects[0].includes("tap");
})());
check("middle button pans", run([mouse("block", 1)]).state.kind === "canvas-pan");
check("space+drag pans", run([mouse("block", 0, true)]).state.kind === "canvas-pan");
check("right button ignored", run([mouse("block", 2)]).state.kind === "idle");

// Completion: one commit after movement, a tap without it
{
  const r = run([touch(1), { type: "move", pointerId: 1, pastSlop: true }, { type: "up", pointerId: 1 }]);
  check("drag commits once", r.state.kind === "idle" && r.effects.flat().filter((e) => e === "commit").length === 1);
}
{
  const r = run([touch(1), { type: "move", pointerId: 1, pastSlop: false }, { type: "up", pointerId: 1 }]);
  check("still press is a tap", r.effects[2].includes("tap") && !r.effects.flat().includes("commit"));
}

// Second pointer: drag restored (no commit), then pinch
{
  const r = run([touch(1), { type: "move", pointerId: 1, pastSlop: true }, touch(2)]);
  check("second finger → pinch", r.state.kind === "pinch-zoom" && r.state.pointers.join() === "1,2");
  check("drag restored before pinch", r.effects[2][0] === "restore" && r.effects[2].includes("pinch"));
  const third = reduce(r.state, touch(3));
  check("third finger ignored", third.state === r.state && third.effects.length === 0);
  const up = reduce(r.state, { type: "up", pointerId: 2 });
  check("lifting one pinch finger → idle + commit", up.state.kind === "idle" && up.effects.join() === "commit");
  const after = reduce(up.state, { type: "move", pointerId: 1, pastSlop: true });
  check("remaining finger doesn't pan", after.state.kind === "idle");
}
{
  const r = run([touch(1, "canvas"), touch(2)]);
  check("pan → pinch keeps scroll", r.effects[1].join() === "pinch");
}

// Cancel from every state restores and returns to idle
for (const start of [touch(1), touch(1, "handle"), touch(1, "canvas")]) {
  const r = run([start, { type: "move", pointerId: 1, pastSlop: true }, { type: "cancel" }]);
  check(`cancel from ${r.effects[0]} → idle`, r.state.kind === "idle" && r.effects[2].join() === "restore");
}
{
  const r = run([touch(1), touch(2), { type: "cancel" }]);
  check("cancel mid-pinch → idle", r.state.kind === "idle" && r.effects[2].join() === "restore");
}
check("cancel while idle does nothing", reduce(IDLE, { type: "cancel" }).effects.length === 0);

// Long press
{
  const r = run([touch(1), { type: "longpress", pointerId: 1 }]);
  check("long press adds to selection", r.state.kind === "idle" && r.effects[1].includes("select-add"));
  const moved = run([touch(1), { type: "move", pointerId: 1, pastSlop: true }, { type: "longpress", pointerId: 1 }]);
  check("long press after moving is ignored", moved.state.kind === "block-drag");
}

// Foreign pointers never affect the owned gesture
{
  const r = run([touch(1), { type: "up", pointerId: 9 }, { type: "move", pointerId: 9, pastSlop: true }]);
  check("foreign pointer ignored", r.state.kind === "block-drag" && !r.state.moved);
}

// Pinch math: the starting midpoint follows the fingers
{
  const f = pinchFrame([{ x: 100, y: 100 }, { x: 200, y: 100 }], [{ x: 50, y: 100 }, { x: 250, y: 100 }], { x: 0, y: 0 }, 0.1, 10);
  check("spread doubles the scale", Math.abs(f.scale - 2) < 1e-9);
  check("midpoint stays put", Math.abs(150 * f.scale + f.tx - 150) < 1e-9 && Math.abs(100 * f.scale + f.ty - 100) < 1e-9);
  const pan = pinchFrame([{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 20, y: 5 }, { x: 30, y: 5 }], { x: 0, y: 0 }, 0.1, 10);
  check("two-finger move pans", pan.scale === 1 && pan.tx === 20 && pan.ty === 5);
  const capped = pinchFrame([{ x: 0, y: 0 }, { x: 10, y: 0 }], [{ x: 0, y: 0 }, { x: 1000, y: 0 }], { x: 0, y: 0 }, 0.5, 3);
  check("scale is clamped", capped.scale === 3);
}

if (failures) {
  console.error(`${failures} gesture check(s) failed`);
  throw new Error("gesture checks failed");
}
console.log("gesture checks passed");
