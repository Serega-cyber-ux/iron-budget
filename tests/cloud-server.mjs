// Сервер синхронизации для тестов: тот же протокол, что у сервера WINTER ARC, только в памяти.
// SYNC_SERVER=папка/server — прогнать те же тесты на настоящем коде сервера.
export async function syncServer({ most = 200 } = {}) {
  const calls = [];
  const real = process.env.SYNC_SERVER;
  let handle;
  if (real) {
    const { default: worker } = await import(`${real}/src/index.js`);
    const { makeD1 } = await import(`${real}/test/d1mock.js`);
    const env = { DB: makeD1(), VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' };
    handle = async (path, body) => {
      const r = await worker.fetch(new Request(`https://s.test${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }), env, { waitUntil() {} });
      return [r.status, await r.json()];
    };
  } else {
    const spaces = new Map();
    handle = async (path, { space, auth, create, since, epoch, records }) => {
      let s = spaces.get(space);
      if (!s && path === '/s/open' && create) spaces.set(space, s = { auth, epoch: 1, rev: 0, records: new Map() });
      if (!s) return [404, { error: 'gone' }];
      if (s.auth !== auth) return [403, { error: 'auth' }];
      if (path === '/s/open') return [200, { ok: true, epoch: s.epoch, rev: s.rev }];
      if (path === '/s/delete') { spaces.delete(space); return [200, { ok: true }]; }
      if (path === '/s/reset') { s.records.clear(); s.rev = 0; s.epoch += 1; return [200, { epoch: s.epoch }]; }
      if (path === '/s/pull') {
        const list = [...s.records].filter(([, r]) => r.rev > since).sort((a, b) => a[1].rev - b[1].rev);
        const part = list.slice(0, 500).map(([rid, r]) => ({ rid, ...r }));
        return [200, { epoch: s.epoch, rev: part.at(-1)?.rev ?? Math.max(since, s.rev), top: s.rev, more: list.length > 500, records: part }];
      }
      if (epoch !== s.epoch) return [409, { error: 'epoch', epoch: s.epoch }];
      if (records.length > 200) return [400, { error: 'records' }];
      const applied = [];
      const conflicts = [];
      for (const { rid, base, blob } of records) {
        const old = s.records.get(rid);
        if ((old?.rev ?? 0) !== base) { conflicts.push({ rid, ...old }); continue; }
        s.rev += 1;
        s.records.set(rid, { rev: s.rev, blob });
        applied.push({ rid, rev: s.rev });
      }
      return [200, { epoch: s.epoch, top: s.rev, applied, conflicts }];
    };
  }
  const server = {
    calls,
    offline: false,
    most,
    async request(path, body) {
      calls.push([path, body]);
      if (body.records?.length > server.most) { // записал часть и оборвался
        await handle(path, { ...body, records: body.records.slice(0, 3) });
        return [500, {}];
      }
      return handle(path, body);
    },
    fetch: async (url, options) => {
      if (server.offline) throw new TypeError('offline');
      const [status, answer] = await server.request(new URL(url).pathname, JSON.parse(options.body));
      return { ok: status === 200, status, json: async () => answer };
    },
  };
  return server;
}
