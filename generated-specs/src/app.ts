import express, { NextFunction, Request, Response } from 'express';
import { DomainValidationError } from './domain/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17.aggregate';
import type { CommandRequest, CommandResult } from './runtime/command-service';
import { claimsFromAuthorization } from './auth/jwt';

type Caller = { subject?: string; roles: string[]; permissions: string[] };

/** What the HTTP layer needs from the runtime kernel (CommandService implements it). The reads exist on the PostgreSQL kernel. */
export interface CommandPort {
  handle(request: CommandRequest): Promise<CommandResult>;
  list?(tenantId: string, aggregateType: string, filters: Record<string, string>, page: number, size: number, caller?: Caller): Promise<unknown>;
  get?(tenantId: string, aggregateType: string, id: string, caller?: Caller): Promise<unknown>;
}

const STATUS: Record<CommandResult['status'], number> = { created: 202, replayed: 200, 'in-progress': 409 };

/** Domain errors as HTTP: 403 for a missing role, 422 (with the fields) for a broken rule. */
function sendError(err: unknown, res: Response, next: NextFunction): void {
  const name = (err as Error)?.name;
  if (name === 'ForbiddenError') { res.status(403).json({ detail: (err as Error).message }); return; }
  // By name: every feature's domain module declares its own DomainValidationError class.
  if (err instanceof DomainValidationError || name === 'DomainValidationError') {
    const errors = (err as { errors?: unknown }).errors;
    res.status(422).json({ detail: (err as Error).message, ...(errors ? { errors } : {}) });
    return;
  }
  next(err);
}

// ghk:implements AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17
export function createApp(commands: CommandPort): express.Express {
  const app = express();
  app.use(express.json());

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  /** The tenant and roles of the validated token (never a header such as X-Tenant-Id); for a public read, the default tenant. */
  const who = (req: Request, publicRead = false): { tenantId: string; caller: Caller } | undefined => {
    const claims = claimsFromAuthorization(req.headers.authorization);
    if (claims) return { tenantId: claims.tenantId, caller: { subject: claims.subject, roles: claims.roles, permissions: claims.permissions } };
    return publicRead ? { tenantId: process.env.GHK_DEFAULT_TENANT ?? 'default', caller: { roles: [], permissions: [] } } : undefined;
  };
  const unauthorized = (res: Response) => res.status(401).json({ detail: 'A valid bearer token with a tenant is required' });

  // One route per feature of the service; each names its aggregate type and whether its List / Get read is public.
  const routes: [string, string, boolean, boolean][] = [['/api/v1/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17', 'AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17', false, false]];
  for (const [route, aggregateType, publicList, publicGet] of routes) {
    app.post(`${route}/:id/:command`, async (req: Request<{ id: string; command: string }>, res: Response, next: NextFunction) => {
      const auth = who(req);
      if (!auth) { unauthorized(res); return; }
      try {
        const result = await commands.handle({
          tenantId: auth.tenantId,
          aggregateType,
          aggregateId: req.params.id,
          command: req.params.command,
          payload: req.body ?? {},
          idempotencyKey: req.header('idempotency-key') ?? undefined,
          traceparent: req.header('traceparent') ?? undefined,
          caller: auth.caller
        });
        res.status(STATUS[result.status]).json(result);
      } catch (err) {
        sendError(err, res, next);
      }
    });
    if (commands.list) app.get(route, async (req: Request, res: Response, next: NextFunction) => {
      const auth = who(req, publicList);
      if (!auth) { unauthorized(res); return; }
      const { page, size, ...filters } = req.query as Record<string, string>;
      try {
        res.json(await commands.list!(auth.tenantId, aggregateType, filters, Number(page ?? 1), Number(size ?? 20), auth.caller));
      } catch (err) {
        sendError(err, res, next);
      }
    });
    if (commands.get) app.get(`${route}/:id`, async (req: Request<{ id: string }>, res: Response, next: NextFunction) => {
      const auth = who(req, publicGet);
      if (!auth) { unauthorized(res); return; }
      try {
        const item = await commands.get!(auth.tenantId, aggregateType, req.params.id, auth.caller);
        if (item) res.json(item);
        else res.status(404).json({ detail: `${aggregateType} ${req.params.id} was not found` });
      } catch (err) {
        sendError(err, res, next);
      }
    });
  }

  return app;
}
