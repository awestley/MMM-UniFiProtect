"use strict"

const test = require("node:test")
const assert = require("node:assert/strict")
const fs = require("node:fs")
const vm = require("node:vm")

// Run the browser module with controllable image decoding and no camera connection.
function setup(options = {}, canDecode = true) {
  let mod
  const decodes = []
  function createElement(tag) {
    const el = {
      dataset: {},
      children: [],
      setAttribute() {},
      appendChild(child) {
        child.parent = this
        this.children.push(child)
      },
      replaceWith(next) {
        const siblings = this.parent.children
        siblings[siblings.indexOf(this)] = next
        next.parent = this.parent
      },
    }
    if (tag === "img" && canDecode) {
      el.decode = () => new Promise((resolve, reject) => decodes.push({ resolve, reject }))
    }
    return el
  }
  vm.runInNewContext(fs.readFileSync(require.resolve("../MMM-UniFiProtect.js"), "utf8"), {
    Module: { register(name, definition) {
      mod = definition
    } },
    document: { createElement },
  })
  mod.config = { ...mod.defaults, ...options }
  mod.doorbellOverlayUntil = Infinity
  mod.doorbellHighlightUntil = {}
  mod.eventToasts = []
  mod.snapshots = {}
  function render(url, id = "front", streamUrl = "") {
    mod.cameras = [{ id, name: id, streamUrl }]
    mod.doorbellOverlayCameraId = id
    mod.snapshots[id] = url
    const root = mod.getDom()
    const overlay = root.children.find(el => el.className === "mmm-unifiprotect-doorbell-overlay")
    return () => overlay?.children[0].children.at(-1)
  }
  return { mod, render, decodes }
}

test("overlay keeps the current frame through redraws until the replacement decodes", async () => {
  const { render, decodes } = setup()
  const first = render("a")()
  assert.equal(first.src, "a")
  assert.equal(render("a")(), first)
  assert.equal(render("b")(), first)
  const current = render("b")
  assert.equal(current(), first)
  assert.equal(decodes.length, 1)
  decodes[0].resolve()
  await Promise.resolve()
  assert.equal(current().src, "b")
  assert.equal(current().alt, "front")
  assert.equal(render("b")(), current())
})

test("late and failed decodes preserve the newest good frame and allow retry", async () => {
  const { render, decodes } = setup()
  render("a")
  render("b")
  const current = render("c")
  decodes[1].resolve()
  decodes[0].resolve()
  await Promise.resolve()
  assert.equal(current().src, "c")
  const failed = render("d")
  decodes[2].reject(new Error("bad JPEG"))
  await Promise.resolve()
  assert.equal(failed().src, "c")
  const retry = render("d")
  decodes[3].resolve()
  await Promise.resolve()
  assert.equal(retry().src, "d")
})

test("switching cameras never shows the previous camera under a new label", async () => {
  const { render, decodes } = setup()
  render("a")
  const previous = render("b")
  const current = render("c", "side")
  assert.equal(current().src, "c")
  decodes[0].resolve()
  await Promise.resolve()
  assert.equal(previous().src, "a")
  assert.equal(current().alt, "side")
})

test("dismissal, suspension and streams release the cached image", () => {
  const { render, mod } = setup()
  render("a")
  mod.doorbellOverlayUntil = 0
  assert.equal(render("b")(), undefined)
  mod.doorbellOverlayUntil = Infinity
  assert.equal(render("c")().src, "c")
  mod.suspend()
  assert.equal(render("d")().src, "d")
  assert.equal(render("e", "front", "https://example.org/live")().className, "mmm-unifiprotect-doorbell-overlay-stream")
  assert.equal(render("f")().src, "f")
})

test("opt-out and browsers without decode use immediate replacement", () => {
  for (const { render, decodes } of [setup({ smoothDoorbellSnapshots: false }), setup({}, false)]) {
    render("a")
    assert.equal(render("b")().src, "b")
    assert.equal(decodes.length, 0)
  }
})
