"use strict"

const test = require("node:test")
const assert = require("node:assert/strict")
const { createSnapshotReader } = require("../helpers/snapshot")

const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xd9])
const success = { statusCode: 200, body: jpeg }
const config = { host: "protect.example:443", hiResSnapshots: true }
const device = { snapshot: async () => "standard" }

test("the Integration API requires explicit opt-in", async () => {
  let calls = 0
  const api = { transport: { send: () => calls++ } }
  for (const hiResSnapshots of [undefined, false, "true"]) {
    const read = createSnapshotReader(api, { hiResSnapshots })
    assert.equal(await read(device, "front"), "standard")
  }
  assert.equal(calls, 0)
})

test("uses the connected transport, encodes the ID and bounds request time", async () => {
  const calls = []
  const read = createSnapshotReader({ transport: {
    async send(url, options) {
      calls.push({ url, options })
      return success
    },
  } }, config)
  assert.equal(await read(device, "front/one"), jpeg)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, "https://protect.example:443/proxy/protect/integration/v1/cameras/front%2Fone/snapshot")
  assert.equal(calls[0].options.method, "GET")
  assert.ok(calls[0].options.signal instanceof AbortSignal)
})

test("brackets bare IPv6 addresses", async () => {
  let target
  const transport = { send(url) {
    target = url
    return success
  } }
  const read = createSnapshotReader({ transport }, { ...config, host: "2001:db8::1" })
  assert.equal(await read(device, "side"), jpeg)
  assert.equal(new URL(target).hostname, "[2001:db8::1]")
})

test("HTTP errors, empty bodies, login pages and truncated frames fall back", async () => {
  for (const response of [
    { statusCode: 403, body: jpeg },
    { statusCode: 200, body: null },
    { statusCode: 200, body: Buffer.alloc(0) },
    { statusCode: 200, body: Buffer.from("<html>") },
    { statusCode: 200, body: Buffer.concat([jpeg, Buffer.from("x")]) },
  ]) {
    const read = createSnapshotReader({ transport: { send: async () => response } }, config)
    assert.equal(await read(device, "front"), "standard")
  }
})

test("failed requests back off per camera and retry after one minute", async (t) => {
  let now = 1000
  t.mock.method(Date, "now", () => now)
  let calls = 0
  const transport = { async send() {
    if (++calls === 1) {
      throw new Error("timeout")
    }
    return success
  } }
  const read = createSnapshotReader({ transport }, config)
  assert.equal(await read(device, "front"), "standard")
  now += 59999
  assert.equal(await read(device, "front"), "standard")
  assert.equal(await read(device, "side"), jpeg)
  now++
  assert.equal(await read(device, "front"), jpeg)
  assert.equal(calls, 3)
})

test("standard snapshot failures still reach the existing error handler", async () => {
  const read = createSnapshotReader({}, config)
  await assert.rejects(read({ async snapshot() {
    throw new Error("camera offline")
  } }, "front"), /camera offline/)
})
