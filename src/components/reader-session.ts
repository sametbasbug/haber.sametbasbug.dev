import { getWorkerEnv } from '#runtime-env';
import { oturumOku } from '../server/session';

// The masthead and the story/profile share one lookup, scoped to this render.
// Never retain a reader in module state or in a shared response cache.
export function pageReader(locals: App.Locals, db: D1Database, request: Request) {
  const page: App.Locals & { haberReader?: ReturnType<typeof oturumOku> } = locals;
  return page.haberReader ??= oturumOku(db, request, Date.now());
}

export function orbitLoginConfigured() {
  const env = getWorkerEnv();
  return Boolean(env.ORBIT_ISSUER && env.ORBIT_CLIENT_ID && env.ORBIT_CLIENT_SECRET);
}
