"use strict"

/**
 * @param {Buffer} buf
 * @returns {string}
 */
function jpegToDataUrl(buf) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) {
    return ""
  }
  return `data:image/jpeg;base64,${buf.toString("base64")}`
}

// Each Protect connection gets its own retry state. Unsupported cameras should
// not incur a second HTTP request on every poll or affect other cameras.
function createSnapshotReader(api, cfg) {
  if (cfg.hiResSnapshots !== true) {
    return device => device.snapshot()
  }

  const host = require("node:net").isIPv6(cfg.host) ? "[" + cfg.host + "]" : cfg.host
  const retryAfter = new Map()
  return async (device, cameraId) => {
    if (Date.now() >= (retryAfter.get(cameraId) || 0)) {
      const url = "https://" + host + "/proxy/protect/integration/v1/cameras/"
        + encodeURIComponent(cameraId) + "/snapshot"
      try {
        const { statusCode, body } = await api.transport.send(url, {
          method: "GET",
          signal: AbortSignal.timeout(4000),
        })
        // A controller may serve a login page with HTTP 200. Check JPEG markers.
        if (statusCode === 200 && Buffer.isBuffer(body) && body.length > 4
          && body.readUInt16BE(0) === 0xffd8 && body.readUInt16BE(body.length - 2) === 0xffd9) {
          retryAfter.delete(cameraId)
          return body
        }
      } catch {
        // Transport errors and timeouts use the standard camera endpoint below.
      }
      retryAfter.set(cameraId, Date.now() + 60000)
    }
    return device.snapshot()
  }
}

module.exports = { createSnapshotReader, jpegToDataUrl }
