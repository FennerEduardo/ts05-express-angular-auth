import { Component, DestroyRef, inject, signal } from '@angular/core';
import { currentSession, onSessionChange } from './api/auth';
import { SignInComponent } from './sign-in.component';
import { AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17PanelComponent } from './autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-panel.component';

const PANELS = [{ id: 'autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17', label: "Autenticación con JWT Middleware en Express.js y Functional Interceptor en Angular 17" }] as const;

/** R-04 (3.7.0): Auth-gated single-panel navigation shell with @defer lazy code-splitting (0 eager 401 calls on load). */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [SignInComponent, AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17PanelComponent],
  template: `
    <app-sign-in />
    @if (signedIn()) {
      <nav aria-label="Aggregates">
        @for (p of panels; track p.id) {
          <button type="button" [attr.aria-current]="active() === p.id ? 'page' : null" (click)="active.set(p.id)">{{ p.label }}</button>
        }
      </nav>
      @switch (active()) {
        @case ('autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17') { @defer { <app-autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-panel /> } }
      }
    }
  `
})
export class AppComponent {
  readonly panels = PANELS;
  readonly signedIn = signal(Boolean(currentSession()));
  readonly active = signal<string>(PANELS[0]?.id ?? '');

  constructor() {
    const unsubscribe = onSessionChange(session => this.signedIn.set(Boolean(session)));
    inject(DestroyRef).onDestroy(unsubscribe);
  }
}
