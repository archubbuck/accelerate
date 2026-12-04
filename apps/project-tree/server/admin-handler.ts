import { randomUUID } from 'node:crypto';
import { createAuthorization } from '@accelerate/identity/authorization';
import { PostgresAuthorizationStore } from '@accelerate/identity/authorization/postgres';
import { PostgresAuthorizationAdmin } from '@accelerate/identity/authorization/postgres/admin';
import { verifyApiKey, type ApiKeyRecord } from '@accelerate/identity/api-keys';
import { createLogger, LOG_LEVELS, type LogEntry, type LogLevel } from '@accelerate/observability/logging';
import type { Pool } from 'pg';
import { boardEvents, ownerRole, permissions, type Permission } from './admin-policy.ts';

type Database = Pick<Pool, 'query' | 'connect'>;
type Input = Record<string, unknown>;

class RequestError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function invalid(): never {
  throw new RequestError(400, 'Invalid request');
}

function string(value: unknown, limit = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u001f\u007f]/u.test(value)) invalid();
  return value.trim();
}

function boolean(value: unknown): boolean {
  if (typeof value !== 'boolean') invalid();
  return value;
}

function permission(value: unknown): Permission {
  if (typeof value !== 'string' || !Object.hasOwn(permissions.descriptions, value)) invalid();
  return value as Permission;
}

async function readBody(request: Request): Promise<Input> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !request.body) invalid();
  const read = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let text = '';
  try {
    for (let chunk = await read.read(); !chunk.done; chunk = await read.read()) {
      bytes += chunk.value.byteLength;
      if (bytes > 4096) invalid();
      text += decoder.decode(chunk.value, { stream: true });
    }
    const value: unknown = JSON.parse(text + decoder.decode());
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
    return value as Input;
  } catch {
    void read.cancel().catch(() => {});
    return invalid();
  } finally {
    read.releaseLock();
  }
}

function response(status: number, requestId: string, data?: unknown): Response {
  const headers = { 'Cache-Control': 'no-store', 'X-Request-Id': requestId };
  return status === 204 ? new Response(null, { status, headers }) : Response.json(data, { status, headers });
}

export function createAdminHandler(db: Database) {
  const auth = createAuthorization({ permissions, store: new PostgresAuthorizationStore(db) });
  const admin = new PostgresAuthorizationAdmin(db, permissions, {
    authorize: ({ actorId }, action) => auth.can(actorId, action === 'audit.read' ? 'administration.audit' : 'administration.manage'),
  });

  async function authenticate(request: Request) {
    const token = /^Bearer (ak_[0-9a-f]{16}_[A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1];
    if (!token) throw new RequestError(401, 'An active Workbranch access key is required');
    const key = await verifyApiKey(token, {
      async getByPrefix(prefix) {
        const { rows } = await db.query<ApiKeyRecord>(`
          SELECT k.id, k.prefix, k.hash, k.subject_id AS "subjectId", k.created_at AS "createdAt",
            k.expires_at AS "expiresAt", k.revoked_at AS "revokedAt"
          FROM workbranch_admin_keys k JOIN workbranch_admin_users u ON u.id = k.subject_id
          WHERE k.prefix = $1 AND u.active
        `, [prefix]);
        return rows;
      },
    });
    if (!key) throw new RequestError(401, 'An active Workbranch access key is required');
    return key.subjectId;
  }

  async function requirePermission(actor: string, key: Permission): Promise<void> {
    if (!await auth.can(actor, key)) throw new RequestError(403, 'Forbidden');
  }

  async function requireUser(id: string): Promise<void> {
    const result = await db.query('SELECT id FROM workbranch_admin_users WHERE id = $1 AND active', [id]);
    if (!result.rows.length) throw new RequestError(404, 'Unknown active account');
  }

  async function loadAccess() {
    const { rows: roles } = await db.query(`
      SELECT r.id, r.name, r.active,
        ARRAY(SELECT g.permission_key FROM authorization_role_permissions g WHERE g.role_id = r.id ORDER BY g.permission_key) AS permissions
      FROM authorization_roles r ORDER BY r.role_key
    `);
    const { rows: users } = await db.query(`
      SELECT u.id, u.name,
        ARRAY(SELECT a.role_id FROM authorization_user_roles a WHERE a.user_id = u.id ORDER BY a.role_id) AS "roleIds"
      FROM workbranch_admin_users u WHERE u.active ORDER BY u.name, u.id
    `);
    return {
      permissions: permissions.keys.map(key => ({ key, label: permissions.descriptions[key] })),
      roles: roles.map(role => ({ ...role, managed: role.id !== ownerRole })),
      users,
    };
  }

  async function changeAccess(actorId: string, body: Input) {
    const context = { actorId };
    if (body.type === 'create-role') {
      const key = string(body.key, 48);
      if (!/^[a-z][a-z0-9-]*$/.test(key) || key === ownerRole) invalid();
      await admin.createRole(context, { id: randomUUID(), key, name: string(body.name), active: true });
      return;
    }
    const roleId = string(body.roleId);
    if (roleId === ownerRole) throw new RequestError(403, 'The owner role is provisioned by the operator');
    if (body.type === 'role-status') {
      await admin.setRoleActive(context, roleId, boolean(body.active));
    } else if (body.type === 'permission') {
      const key = permission(body.permission);
      if (boolean(body.granted)) await admin.grant(context, roleId, key);
      else await admin.revoke(context, roleId, key);
    } else if (body.type === 'assignment') {
      const id = string(body.userId);
      await requireUser(id);
      if (boolean(body.assigned)) await admin.assign(context, id, roleId);
      else await admin.unassign(context, id, roleId);
    } else invalid();
  }

  function logger(service: string, requestId: string, traceId?: string) {
    return createLogger({
      service, level: 'trace', context: { requestId, ...(traceId && { traceId }) },
      transports: [{ async write(entry: LogEntry) {
        await db.query(`
          INSERT INTO workbranch_logs (occurred_at,level,service,message,request_id,trace_id)
          VALUES ($1,$2,$3,$4,$5,$6)
        `, [entry.timestamp, entry.level, entry.service, entry.message, entry.context.requestId, entry.context.traceId ?? null]);
      } }],
      onTransportError: () => console.error('Workbranch log transport failed', { requestId }),
    });
  }

  async function searchLogs(url: URL) {
    const level = url.searchParams.get('level');
    const since = url.searchParams.get('since');
    const correlation = url.searchParams.get('correlationId');
    if (level && !LOG_LEVELS.includes(level as LogLevel)) invalid();
    if (since && (!/^\d{4}-\d\d-\d\dT/.test(since) || !Number.isFinite(Date.parse(since)))) invalid();
    if (correlation) string(correlation, 128);
    const { rows } = await db.query(`
      SELECT occurred_at AS timestamp, level, service, message, request_id AS "requestId", trace_id AS "traceId"
      FROM workbranch_logs
      WHERE ($1::text IS NULL OR level = $1)
        AND ($2::timestamptz IS NULL OR occurred_at >= $2)
        AND ($3::text IS NULL OR request_id = $3 OR trace_id = $3)
        AND occurred_at >= now() - interval '30 days'
      ORDER BY occurred_at DESC, id DESC LIMIT 100
    `, [level || null, since || null, correlation || null]);
    return rows;
  }

  return async function handle(request: Request): Promise<Response> {
    const requestId = randomUUID();
    const url = new URL(request.url);
    const action = url.searchParams.get('action');
    const get = request.method === 'GET';
    const post = request.method === 'POST';
    if (!get && !post) return response(405, requestId, { error: 'Method not allowed' });
    const traceId = /^00-([0-9a-f]{32})-[0-9a-f]{16}-[0-9a-f]{2}$/.exec(request.headers.get('traceparent') ?? '')?.[1];
    const service = logger('workbranch-api', requestId, traceId);
    let actor: string | undefined;
    try {
      const authenticatedActor = await authenticate(request);
      actor = authenticatedActor;
      if (get && action === 'session') {
        const keys = await Promise.all(permissions.keys.map(async key => await auth.can(authenticatedActor, key) ? key : null));
        service.info('Administration session checked');
        return response(200, requestId, { permissions: keys.filter(Boolean) });
      }
      if (get && action === 'access') {
        await requirePermission(actor, 'administration.read');
        return response(200, requestId, await loadAccess());
      }
      if (post && action === 'access') {
        await requirePermission(actor, 'administration.manage');
        await changeAccess(actor, await readBody(request));
        service.info('Access settings changed');
        return response(204, requestId);
      }
      if (post && action === 'inspect') {
        await requirePermission(actor, 'administration.read');
        const body = await readBody(request);
        const userId = string(body.userId);
        await requireUser(userId);
        return response(200, requestId, await auth.evaluate(userId, permission(body.permission)));
      }
      if (get && action === 'audit') {
        const events = await admin.listAuditEvents({ actorId: actor }, 100);
        return response(200, requestId, events.map(event => ({
          timestamp: event.occurredAt, actor: event.actorId, action: event.action, target: event.targetId,
        })));
      }
      if (get && action === 'logs') {
        await requirePermission(actor, 'logging.read');
        return response(200, requestId, await searchLogs(url));
      }
      if (post && action === 'event') {
        await requirePermission(actor, 'logging.write');
        const message = string((await readBody(request)).message);
        if (!Object.hasOwn(boardEvents, message)) invalid();
        const browserLogger = logger('workbranch', requestId, traceId);
        browserLogger[boardEvents[message as keyof typeof boardEvents]](message);
        await browserLogger.flush();
        return response(204, requestId);
      }
      return response(404, requestId, { error: 'Unknown action or method' });
    } catch (error) {
      if (error instanceof RequestError) {
        if (actor && error.status === 403) service.warn('Administrative action denied');
        return response(error.status, requestId, { error: error.message });
      }
      if (error instanceof Error && error.message === 'Forbidden') {
        service.warn('Administrative action denied');
        return response(403, requestId, { error: 'Forbidden' });
      }
      if (error instanceof Error && error.message === 'Unknown role') {
        return response(404, requestId, { error: 'Unknown role' });
      }
      const code = (error as { code?: string } | null)?.code;
      if (code === '23505' || code === '23503') return response(409, requestId, { error: 'Role or assignment conflict' });
      service.error('Administration request failed');
      return response(500, requestId, { error: 'Administration request failed' });
    } finally {
      await service.flush();
    }
  };
}
