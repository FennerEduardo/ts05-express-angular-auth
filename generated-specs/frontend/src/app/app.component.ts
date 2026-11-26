import { Component } from '@angular/core';
import { SignInComponent } from './sign-in.component';
import { AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17PanelComponent } from './autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-panel.component';

/** The sign-in and the panel of every feature of the service. */
@Component({
  selector: 'app-root',
  standalone: true,
  imports: [SignInComponent, AutenticacionConJwtMiddlewareEnExpressJsYFunctionalInterceptorEnAngular17PanelComponent],
  template: `
    <app-sign-in />
    <app-autenticacion-con-jwt-middleware-en-express-js-y-functional-interceptor-en-angular17-panel />
  `
})
export class AppComponent {}
