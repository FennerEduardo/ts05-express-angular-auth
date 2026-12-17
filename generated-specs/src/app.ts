import express, { NextFunction, Request, Response } from 'express';
import { DomainValidationError } from './domain/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17.aggregate';
import type { CommandRequest, CommandResult } from './runtime/command-service';
import { claimsFromAuthorization } from './auth/jwt';
import { ERROR_STYLE, errorResponse, type ErrorOptions } from './http/problem';

type Caller = { subject?: string; roles: string[]; permissions: string[] };

/** An error response in the service's style (api.errors: RFC 9457 problem, or the 3.x { detail, errors }). */
function sendProblem(req: Request, res: Response, status: number, detail: string, options: ErrorOptions = {}): void {
  const { contentType, body } = errorResponse(status, detail, { instance: req.originalUrl, traceparent: req.header('traceparent') ?? undefined, ...options });
  res.status(status).type(contentType).send(JSON.stringify(body));
}

/** What the HTTP layer needs from the runtime kernel (CommandService implements it). The reads exist on the PostgreSQL kernel. */
export interface CommandPort {
  handle(request: CommandRequest): Promise<CommandResult>;
  list?(tenantId: string, aggregateType: string, filters: Record<string, string>, page: number, size: number, caller?: Caller): Promise<unknown>;
  get?(tenantId: string, aggregateType: string, id: string, caller?: Caller): Promise<unknown>;
  /** A named query of the features (GET <route>/queries/<name>, 3.8.0 PD-05). */
  query?(tenantId: string, aggregateType: string, name: string, filters: Record<string, string>, page: number, size: number, caller?: Caller): Promise<unknown>;
}

const STATUS: Record<CommandResult['status'], number> = { created: 202, replayed: 200, 'in-progress': 409, 'key-reused': 422 };

/** Domain errors as HTTP: 403 for a missing role, 422 for a broken rule (VALIDATION with the fields, else DOMAIN_RULE). */
function sendError(err: unknown, req: Request, res: Response, next: NextFunction): void {
  const name = (err as Error)?.name;
  if (name === 'ForbiddenError') { sendProblem(req, res, 403, (err as Error).message, { code: 'FORBIDDEN' }); return; }
  // Another owner's aggregate (BOLA): not found, so its existence is not revealed.
  if (name === 'NotFoundError') { sendProblem(req, res, 404, (err as Error).message, { code: 'NOT_FOUND' }); return; }
  // By name: every feature's domain module declares its own DomainValidationError class.
  if (err instanceof DomainValidationError || name === 'DomainValidationError') {
    const errors = (err as { errors?: unknown }).errors;
    sendProblem(req, res, 422, (err as Error).message, { code: errors ? 'VALIDATION' : 'DOMAIN_RULE', errors });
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
  const who = async (req: Request, publicRead = false): Promise<{ tenantId: string; caller: Caller } | undefined> => {
    const claims = await claimsFromAuthorization(req.headers.authorization);
    if (claims) return { tenantId: claims.tenantId, caller: { subject: claims.subject, roles: claims.roles, permissions: claims.permissions } };
    return publicRead ? { tenantId: process.env.GHK_DEFAULT_TENANT ?? 'default', caller: { roles: [], permissions: [] } } : undefined;
  };
  const unauthorized = (req: Request, res: Response) => sendProblem(req, res, 401, 'A valid bearer token with a tenant is required', { code: 'UNAUTHENTICATED' });

  // One route per feature of the service; each names its aggregate type, whether its List / Get read is public and its
  // public named queries.
  const routes: [string, string, boolean, boolean, string[]][] = [['/api/v1/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17', 'AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17', false, false, []]];
  for (const [route, aggregateType, publicList, publicGet, publicQueries] of routes) {
    app.post(`${route}/:id/:command`, async (req: Request<{ id: string; command: string }>, res: Response, next: NextFunction) => {
      const auth = await who(req);
      if (!auth) { unauthorized(req, res); return; }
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
        // RFC 9457: a request still in progress is a problem, not a command result.
        if (result.status === 'in-progress' && ERROR_STYLE === 'problem') {
          sendProblem(req, res, 409, 'A request with this Idempotency-Key is still in progress', { code: 'IDEMPOTENCY_IN_PROGRESS' });
          return;
        }
        // 3.8.0 PD-02: the same Idempotency-Key with another body.
        if (result.status === 'key-reused' && ERROR_STYLE === 'problem') {
          sendProblem(req, res, 422, 'This Idempotency-Key was used with another request body', { code: 'IDEMPOTENCY_KEY_REUSED' });
          return;
        }
        res.status(STATUS[result.status]).json(result);
      } catch (err) {
        sendError(err, req, res, next);
      }
    });
    // Named queries (3.8.0 PD-05): the list with the query's own roles; a By<Field> query requires that filter.
    if (commands.query) app.get(`${route}/queries/:name`, async (req: Request<{ name: string }>, res: Response, next: NextFunction) => {
      const auth = await who(req, publicQueries.includes(req.params.name));
      if (!auth) { unauthorized(req, res); return; }
      const { page, size, ...filters } = req.query as Record<string, string>;
      try {
        res.json(await commands.query!(auth.tenantId, aggregateType, req.params.name, filters, Number(page ?? 1), Number(size ?? 20), auth.caller));
      } catch (err) {
        sendError(err, req, res, next);
      }
    });
    if (commands.list) app.get(route, async (req: Request, res: Response, next: NextFunction) => {
      const auth = await who(req, publicList);
      if (!auth) { unauthorized(req, res); return; }
      const { page, size, ...filters } = req.query as Record<string, string>;
      try {
        res.json(await commands.list!(auth.tenantId, aggregateType, filters, Number(page ?? 1), Number(size ?? 20), auth.caller));
      } catch (err) {
        sendError(err, req, res, next);
      }
    });
    if (commands.get) app.get(`${route}/:id`, async (req: Request<{ id: string }>, res: Response, next: NextFunction) => {
      const auth = await who(req, publicGet);
      if (!auth) { unauthorized(req, res); return; }
      try {
        const item = await commands.get!(auth.tenantId, aggregateType, req.params.id, auth.caller);
        if (item) res.json(item);
        else sendProblem(req, res, 404, `${aggregateType} ${req.params.id} was not found`, { code: 'NOT_FOUND' });
      } catch (err) {
        sendError(err, req, res, next);
      }
    });
  }

  // RFC 9457 for the rest too: a malformed JSON body (400) and unexpected errors (500, without their message).
  if (ERROR_STYLE === 'problem') {
    app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
      if (res.headersSent) { next(err); return; }
      const status = (err as { status?: number })?.status;
      if (status === 400) { sendProblem(req, res, 400, 'The request body is not valid JSON', { code: 'BAD_REQUEST' }); return; }
      console.error(err);
      sendProblem(req, res, 500, 'The service could not process the request', { code: 'INTERNAL' });
    });
  }

  return app;
}
