import crypto from 'node:crypto';

// Who may drive which presenter.
//
// Every device that runs Present has its own presenter, found through a hash of the secret device id its browser keeps. Remote
// control is the one exception: another presenter asks, the host approves, and from then on the remote's device is mapped to the
// HOST's presenter (the `grants` below). The remote never learns the host's secret id, and the host can end it at any time.
// Everything that used to say "this device's presenter" asks `effectiveOutId` instead, so remotes and hosts share one place.
const DEVICE_RE = /^[A-Za-z0-9_-]{16,80}$/;
export const isDeviceId = (v) => DEVICE_RE.test(String(v ?? ''));
export const outputIdFor = (deviceId) => crypto.createHash('sha256').update(`present-out:${deviceId}`).digest('hex').slice(0, 24);
export const ctrlRoomName = (outId) => `present-ctrl:${outId}`;
export const outRoomName = (outId) => `present-out:${outId}`;
// A short public name for a remote device (what the host sees and kicks by). Not the device's own presenter id.
export const remoteTag = (deviceHash) => crypto.createHash('sha256').update(`present-remote:${deviceHash}`).digest('hex').slice(0, 12);

// remote device (hashed) -> { outId (the host's presenter), userId, name, label, hostName, since }
export const grants = new Map();

export const effectiveOutId = (deviceId) => {
  const own = outputIdFor(deviceId);
  return grants.get(own)?.outId ?? own;
};

let io = null;
export const setLinkIo = (instance) => {
  io = instance;
};

// Tells every controller of the presenter this request's device is driving (its own, or the host's when it is a remote).
export function notifyControllers(req, event, payload) {
  const id = String(req.headers?.['x-device-id'] || '');
  if (!io || !isDeviceId(id)) return;
  io.to(ctrlRoomName(effectiveOutId(id))).emit(event, payload);
}
