import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from './auth';

/** Deja pasar solo al administrador; cualquier otro vuelve a la caja. */
export const adminGuard: CanActivateFn = async () => {
  const auth = inject(Auth);
  const router = inject(Router);
  await auth.esperarSesion();
  return auth.esAdmin() ? true : router.createUrlTree(['/caja']);
};