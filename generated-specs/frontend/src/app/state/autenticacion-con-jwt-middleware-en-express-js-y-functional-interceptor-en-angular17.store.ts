import { inject } from '@angular/core';
import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { CommandName, CommandResult, AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17Item } from '../api/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-client';
import { AUTENTICACION_CON_JWT_MIDDLEWARE_EN_EXPRESS_JS_Y_FUNCTIONAL_INTERCEPTOR_EN_ANGULAR17_CLIENT } from '../api/autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-client.token';

interface AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17StateModel {
  events: CommandResult[];
  items: AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17Item[];
  total: number;
  loading: boolean;
  error: string | null;
}

const newKey = () => globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);

export const AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17Store = signalStore(
  { providedIn: 'root' },
  withState<AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17StateModel>({ events: [], items: [], total: 0, loading: false, error: null }),
  withMethods((store, client = inject(AUTENTICACION_CON_JWT_MIDDLEWARE_EN_EXPRESS_JS_Y_FUNCTIONAL_INTERCEPTOR_EN_ANGULAR17_CLIENT)) => ({
    /** Reads the tenant's Autenticación con JWT Middleware en Express.js y Functional Interceptor en Angular 17 aggregates (the List query). */
    async load(filters: Record<string, string> = {}): Promise<void> {
      try {
        const page = await client.list(filters);
        patchState(store, { items: page.items, total: page.total, error: null });
      } catch (err) {
        patchState(store, { error: err instanceof Error ? err.message : 'Request failed' });
      }
    },
    async execute(id: string, command: CommandName, payload?: Record<string, unknown>): Promise<void> {
      patchState(store, { loading: true, error: null });
      try {
        const event = await client.execute(id, command, payload, { idempotencyKey: newKey() });
        patchState(store, { events: [...store.events(), event], loading: false });
      } catch (err) {
        patchState(store, { loading: false, error: err instanceof Error ? err.message : 'Request failed' });
      }
    },
    /** Applies an event pushed by the backend (SignalR). */
    receive(event: CommandResult): void {
      patchState(store, { events: [...store.events(), event] });
    }
  }))
);
