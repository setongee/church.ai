import crypto from 'node:crypto';
import { PresentSession } from '../models/PresentSession.model.js';
import { recordActivity } from '../services/activity.service.js';
import { ctrlRoomName, grants, outputIdFor, remoteTag } from '../services/presentLink.service.js';

// Remote control: one presenter drives another presenter's screen, with that presenter's approval.
//
//   host    a presenter with Present open ("here"). It appears in other presenters' list unless it switched requests off.
//   remote  another presenter who asked and was accepted. Its device is mapped to the host's presenter (presentLink.service), so
//           every control event it sends lands on the host's screen, and it hears everything the host's controller hears.
//
// Both keep working at the same time: they share ONE display state held on the server, and every change reaches the other.
// The host can disconnect a remote at any time, a remote can leave, and nothing outlives the host: a connection ends when the host
// has been away for a while, or after twelve hours.
const ASK_MS = 60_000; // how long a request waits for an answer
const COOLDOWN_MS = 8_000; // after a "no" (or no answer), the same device can't ask the same host again for a few seconds
const HOST_GONE_MS = 10 * 60_000;
const MAX_MS = 12 * 3600_000;

const clean = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const reply = (ack, body) => typeof ack === 'function' && ack(body);

export function createRemote(io, { rooms }) {
  const asks = new Map(); // id -> { id, outId, fromHash, fromUser, label, timer }
  const cooldown = new Map(); // `${fromHash}>${outId}` -> time it ends

  const hashOf = (s) => (s.data.deviceHash ??= s.data.deviceId ? outputIdFor(s.data.deviceId) : '');
  const deviceSockets = (hash, except = '') => [...io.sockets.sockets.values()].filter((s) => s.id !== except && hashOf(s) === hash);
  const hostSockets = (room) => [...room.hosts.keys()].map((id) => io.sockets.sockets.get(id)).filter(Boolean);
  const grantsTo = (outId) => [...grants.entries()].filter(([, g]) => g.outId === outId);

  // What everyone in a presenter's controller room is told about who is connected to it.
  const roster = (room) => {
    const names = new Map();
    for (const h of room.hosts.values()) names.set(String(h.userId), { name: h.name, label: h.label });
    return {
      allow: room.allow,
      hosts: [...names.values()],
      remotes: grantsTo(room.outId).map(([hash, g]) => ({ id: remoteTag(hash), name: g.name, label: g.label, since: g.since })),
    };
  };
  const pushRoster = (room) => io.to(ctrlRoomName(room.outId)).emit('present:remote:roster', roster(room));

  // The answer to "who am I connected to" a controller gets when it joins.
  const meta = (socket, room) => {
    const g = grants.get(hashOf(socket));
    return { remote: g ? { hostName: g.hostName, label: g.hostLabel, since: g.since } : null, roster: roster(room) };
  };

  function addHost(socket, room, label) {
    if (!socket.data.user) return;
    room.hosts.set(socket.id, { userId: socket.data.user._id, name: socket.data.user.name || 'Presenter', label: clean(label, 60) || 'A device' });
    room.hostGoneAt = 0;
    pushRoster(room);
  }
  function removeHost(socket) {
    const room = rooms.get(hashOf(socket));
    if (room?.hosts.delete(socket.id)) {
      if (!room.hosts.size) {
        room.hostGoneAt = Date.now();
        for (const ask of [...asks.values()]) if (ask.outId === room.outId) settle(ask, 'expired'); // nobody left to answer
      }
      pushRoster(room);
    }
  }

  // A controller joined its presenter ({ here: true } = Present is open on it, so it can be asked for).
  function onJoin(socket, room, opts) {
    const remote = grants.has(hashOf(socket));
    if (remote) return;
    if (opts?.here) addHost(socket, room, opts.label);
  }

  function endRemote(hash, reason) {
    const g = grants.get(hash);
    if (!g) return;
    grants.delete(hash);
    for (const s of deviceSockets(hash)) {
      s.leave(ctrlRoomName(g.outId));
      s.join(ctrlRoomName(hash));
      s.emit('present:remote:changed', { state: 'left', reason });
    }
    const room = rooms.get(g.outId);
    if (room) pushRoster(room);
  }

  function settle(ask, status) {
    clearTimeout(ask.timer);
    asks.delete(ask.id);
    const room = rooms.get(ask.outId);
    if (room) for (const h of hostSockets(room)) h.emit('present:remote:ask:done', { id: ask.id });
    for (const s of deviceSockets(ask.fromHash)) s.emit('present:remote:result', { id: ask.id, status });
    if (status !== 'accepted') cooldown.set(`${ask.fromHash}>${ask.outId}`, Date.now() + COOLDOWN_MS);
  }

  function begin(ask) {
    const room = rooms.get(ask.outId);
    const host = room && [...room.hosts.values()][0];
    if (!room || !host) return 'gone';
    if (grants.has(ask.fromHash) || grantsTo(ask.fromHash).length) return 'busy';
    const label = ask.label;
    grants.set(ask.fromHash, { outId: ask.outId, userId: ask.fromUser._id, name: ask.fromUser.name || 'Presenter', label, hostName: host.name, hostLabel: host.label, since: Date.now() });
    for (const s of deviceSockets(ask.fromHash)) {
      removeHost(s);
      s.leave(ctrlRoomName(ask.fromHash));
      s.join(ctrlRoomName(ask.outId));
      s.emit('present:remote:changed', { state: 'joined' });
    }
    pushRoster(room);
    void recordActivity({ user: ask.fromUser, kind: 'present', text: `Took remote control of ${host.name}’s presenter` });
    return 'ok';
  }

  async function list(socket) {
    const me = hashOf(socket);
    const myUser = String(socket.data.user?._id);
    const found = [];
    for (const r of rooms.values()) {
      if (r.outId === me || !r.allow || !r.hosts.size) continue;
      const h = [...r.hosts.values()][0];
      if (String(h.userId) === myUser) continue;
      found.push({ id: r.outId, name: h.name, label: h.label, live: r.state.mode === 'live' && Boolean(r.state.slide), outputs: r.state.outputs || 0, remotes: grantsTo(r.outId).length, schedule: '' });
    }
    if (found.length) {
      const open = await PresentSession.find({ endedAt: null, device: { $in: found.map((d) => d.id) } }).select('device scheduleName').lean();
      for (const d of found) d.schedule = open.find((x) => x.device === d.id)?.scheduleName || '';
    }
    return found.sort((a, b) => a.name.localeCompare(b.name));
  }

  const sweep = setInterval(() => {
    for (const [hash, g] of [...grants]) {
      const room = rooms.get(g.outId);
      const away = room && !room.hosts.size && room.hostGoneAt && Date.now() - room.hostGoneAt > HOST_GONE_MS;
      if (!room || away || Date.now() - g.since > MAX_MS) endRemote(hash, 'expired');
    }
  }, 30_000);
  sweep.unref?.();

  function register(socket) {
    // Others who are in Present right now, and who I'm connected to.
    socket.on('present:remote:list', async (ack) => {
      if (!socket.data.user || !socket.data.deviceId) return reply(ack, { devices: [], current: '' });
      try {
        reply(ack, { devices: await list(socket), current: grants.get(hashOf(socket))?.outId ?? '' });
      } catch {
        reply(ack, { devices: [], current: '', error: 'Couldn’t load the list.' });
      }
    });

    // Ask a host to let me drive its presenter.
    socket.on('present:remote:request', (a, ack) => {
      const to = String(a?.to ?? '');
      const me = hashOf(socket);
      const room = /^[a-f0-9]{24}$/.test(to) ? rooms.get(to) : null;
      const no = (error) => reply(ack, { ok: false, error });
      if (!socket.data.user || !me) return no('Sign in again to use remote.');
      if (!room || !room.hosts.size) return no('That device isn’t in Present right now.');
      if (to === me) return no('That’s this device.');
      if (grants.has(me)) return no('You’re already controlling another device. Leave it first.');
      if (grantsTo(me).length) return no('Someone is controlling your screen. Disconnect them first.');
      if (!room.allow) return no('That presenter isn’t accepting remote requests.');
      if ([...room.hosts.values()].some((h) => String(h.userId) === String(socket.data.user._id))) return no('That’s your own presenter.');
      if ((cooldown.get(`${me}>${to}`) ?? 0) > Date.now()) return no('Wait a few seconds before asking again.');
      for (const old of [...asks.values()]) if (old.fromHash === me) settle(old, 'cancelled'); // one open request at a time
      const label = clean(a?.label, 60) || 'A device';
      const ask = { id: crypto.randomBytes(8).toString('hex'), outId: to, fromHash: me, fromUser: { _id: socket.data.user._id, name: socket.data.user.name }, label, timer: null };
      ask.timer = setTimeout(() => settle(ask, 'expired'), ASK_MS);
      asks.set(ask.id, ask);
      for (const h of hostSockets(room)) h.emit('present:remote:ask', { id: ask.id, from: { name: ask.fromUser.name || 'A presenter', label }, seconds: ASK_MS / 1000 });
      reply(ack, { ok: true, id: ask.id, seconds: ASK_MS / 1000 });
    });

    socket.on('present:remote:cancel', (a) => {
      const ask = asks.get(String(a?.id ?? ''));
      if (ask && ask.fromHash === hashOf(socket)) settle(ask, 'cancelled');
    });

    // The host's answer. Only a controller of that very presenter may answer (a remote cannot admit another remote).
    socket.on('present:remote:answer', (a) => {
      const ask = asks.get(String(a?.id ?? ''));
      const room = ask && rooms.get(ask.outId);
      if (!ask || !room || !room.hosts.has(socket.id)) return;
      if (!a.accept) return settle(ask, 'declined');
      const result = begin(ask);
      settle(ask, result === 'ok' ? 'accepted' : result === 'busy' ? 'busy' : 'expired');
    });

    // The host turns requests on or off.
    socket.on('present:remote:allow', (a) => {
      const room = rooms.get(hashOf(socket));
      if (!room || !room.hosts.has(socket.id)) return;
      room.allow = Boolean(a?.on);
      pushRoster(room);
    });

    // The host disconnects one remote (or all of them).
    socket.on('present:remote:kick', (a) => {
      const room = rooms.get(hashOf(socket));
      if (!room || !room.hosts.has(socket.id)) return;
      const which = String(a?.id ?? '');
      for (const [hash] of grantsTo(room.outId)) if (which === 'all' || remoteTag(hash) === which) endRemote(hash, 'removed');
    });

    // A remote goes back to its own presenter.
    socket.on('present:remote:leave', () => endRemote(hashOf(socket), 'left'));

    // Present was closed on this device: it can't be asked for any more.
    socket.on('present:away', () => removeHost(socket));

    socket.on('disconnect', () => {
      removeHost(socket);
      const me = hashOf(socket);
      if (me && !deviceSockets(me, socket.id).length) for (const ask of [...asks.values()]) if (ask.fromHash === me) settle(ask, 'cancelled');
    });
  }

  return { register, onJoin, meta };
}
