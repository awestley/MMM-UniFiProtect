"use strict"

const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const vm = require("node:vm")

function setup(options = {}) {
  let mod
  let now = 1000
  let sweep
  vm.runInNewContext(fs.readFileSync(require.resolve("../MMM-UniFiProtect.js"), "utf8"), {
    Module: { register(name, definition) {
      mod = definition
    } },
    Date: { now: () => now },
    setInterval(fn) {
      sweep = fn
      return 1
    },
  })
  Object.assign(mod, {
    config: { ...mod.defaults, protectNativeLive: false, ...options },
    cameras: [{ id: "front" }, { id: "side" }],
    eventToasts: [],
    doorbellHighlightUntil: {},
    doorbellOverlayUntil: 0,
    _nextHighlightExpiry: 0,
    alerts: [],
    updates: 0,
    sounds: 0,
    dbg() {},
    sendNotification(name, payload) {
      this.alerts.push(payload)
    },
    scheduleUpdateDom() {
      this.updates++
    },
    updateDom() {
      this.updates++
    },
    playDoorbellSound() {
      this.sounds++
    },
    emit(type, cameraId = "front") {
      this.socketNotificationReceived("UNIFIPROTECT_EVENT", { type, cameraId, object: "person" })
    },
    advance(ms) {
      now += ms
      sweep()
    },
  })
  mod.startToastSweep()
  return mod
}

const both = { overlayOnMotion: true, overlayOnSmart: true }

test("defaults keep motion and smart notifications and show only ring overlays", () => {
  const m = setup()
  m.emit("motion")
  m.emit("smart")
  assert.equal(m.alerts.length, 2)
  assert.equal(m.doorbellOverlayUntil, 0)
  m.emit("ring")
  assert.equal(m.overlayTitle, "Doorbell")
  assert.equal(m.doorbellOverlayUntil, 15000)
  assert.equal(m.sounds, 1)
  assert.ok(m.doorbellHighlightUntil.front)
})

test("motion and smart overlays opt in independently and redraw with MagicMirror alerts", () => {
  for (const [key, type, other, label] of [
    ["overlayOnMotion", "motion", "smart", "Motion"],
    ["overlayOnSmart", "smart", "motion", "AI: person"],
  ]) {
    const m = setup({ [key]: true })
    m.emit(other)
    assert.equal(m.doorbellOverlayUntil, 0)
    m.emit(type)
    assert.equal(m.overlayTitle, label)
    assert.equal(m.doorbellOverlayUntil, 21000)
    assert.equal(m.updates, 1)
    assert.equal(m.sounds, 0)
    assert.deepEqual(m.doorbellHighlightUntil, {})
  }
})

test("only configured cameras can take over and removing a camera closes its overlay", () => {
  const m = setup(both)
  m.emit("motion")
  for (const type of ["motion", "smart", "ring"]) {
    m.emit(type, "unknown")
    assert.equal(m.doorbellOverlayCameraId, "front")
  }
  assert.equal(m.alerts.length, 4)
  m.socketNotificationReceived("UNIFIPROTECT_CAMERAS", { cameras: [{ id: "side" }] })
  assert.equal(m.doorbellOverlayUntil, 0)
  assert.equal(m.doorbellOverlayCameraId, "")
})

test("ring takes priority until expiry, then smart detections can open again", () => {
  const m = setup({ ...both, doorbellOverlayDurationMs: 3000 })
  m.emit("motion")
  m.emit("ring", "side")
  m.emit("smart")
  assert.equal(m.doorbellOverlayCameraId, "side")
  assert.equal(m.doorbellOverlayUntil, 4000)
  m.advance(3000)
  assert.equal(m.doorbellOverlayCameraId, "")
  m.emit("smart")
  assert.equal(m.doorbellOverlayCameraId, "front")
})

test("new events restart the custom timer with local toasts", () => {
  const m = setup({ ...both, motionOverlayDurationMs: 5000, useMagicMirrorAlerts: false })
  m.emit("motion")
  m.advance(2000)
  m.emit("smart", "side")
  assert.equal(m.eventToasts.length, 2)
  assert.equal(m.doorbellOverlayCameraId, "side")
  assert.equal(m.doorbellOverlayUntil, 8000)
  m.advance(5000)
  assert.equal(m.doorbellOverlayUntil, 0)
})

test("disabling overlays leaves notifications enabled for all events", () => {
  const m = setup({ ...both, doorbellOverlay: false })
  for (const type of ["motion", "smart", "ring"]) {
    m.emit(type)
  }
  assert.equal(m.doorbellOverlayUntil, 0)
  assert.equal(m.alerts.length, 3)
})
