import { Routes } from '@angular/router';
import { turnoGuard } from './core/caja/turno.guard';
import { adminGuard } from './core/auth/admin.guard';

import {
  cambioClaveGuard,
  invitadoGuard,
  sesionGuard
} from './core/auth/auth.guards';

export const routes: Routes = [

  // LOGIN
  {
    path: 'login',
    canActivate: [invitadoGuard],
    loadComponent: () =>
      import('./features/auth/login/login')
        .then(m => m.Login)
  },

  // CAMBIO DE CONTRASEÑA
  {
    path: 'cambiar-clave',
    canActivate: [cambioClaveGuard],
    loadComponent: () =>
      import('./features/auth/cambiar-clave/cambiar-clave')
        .then(m => m.CambiarClave)
  },

  // INICIO: por ahora lleva a la caja
  {
    path: 'inicio',
    redirectTo: 'caja',
    pathMatch: 'full'
  },

  // MÓDULO DE CAJA
  {
    path: 'caja',
    loadComponent: () =>
      import('./shared/layout/main-layout/main-layout')
        .then(m => m.MainLayout),
    canActivate: [sesionGuard],
    children: [
      {
        path: '',
        redirectTo: 'apertura',
        pathMatch: 'full'
      },
      {
        path: 'apertura',
        loadComponent: () =>
          import('./features/caja/apertura-caja/apertura-caja')
            .then(m => m.AperturaCaja)
      },
      {
        path: 'ventas',
        loadComponent: () =>
          import('./features/ventas/vender/vender')
            .then(m => m.Vender)
      },
      {
        path: 'venta',
        loadComponent: () =>
          import('./features/ventas/venta/venta')
            .then(m => m.Venta)
      },
      {
        path: 'cuentas',
        loadComponent: () =>
          import('./features/cuentas/cuentas-abiertas/cuentas-abiertas')
            .then(m => m.CuentasAbiertas)
      },
      {
        path: 'productos',
        loadComponent: ()=>
          import('./features/productos/productos/productos')
        .then(m => m.Productos)
      },
      //cuadre de inventario
      { path: 'cuadre', canActivate: [turnoGuard],
       loadComponent: () => 
        import('./features/inventario/cuadre-inventario/cuadre-inventario').then(m => m.CuadreInventario) 
      },
      {
        path: 'compras',
        canActivate: [turnoGuard],
        loadComponent: () =>
          import('./features/compras/compras/compras')
            .then(m => m.Compras)
      },
            {
        path: 'gastos',
        canActivate: [turnoGuard],
        loadComponent: () =>
          import('./features/gastos/gastos')
            .then(m => m.Gastos)
      },
      {
        path: 'cierre',
        canActivate: [turnoGuard],
        loadComponent: () =>
         import('./features/caja/cierre-caja/cierre-caja')
            .then(m => m.CierreCaja)
      },
      {
        path: 'torneos',
        canActivate: [turnoGuard],
        loadComponent: ()=>
          import('./features/torneos/torneos')
        .then(m => m.Torneos)
      },
      {
        path: 'reportes',
        canActivate: [adminGuard],
        loadComponent: () =>
          import('./features/reportes/reportes')
            .then(m => m.Reportes)
      },
      {
        path: 'empleados',
        canActivate: [turnoGuard],
        loadComponent: ()=>
          import('./features/empleados/empleados')
        .then(m => m.Empleados)
      },
      
    ]
  },

  // RUTA PRINCIPAL
  {
    path: '',
    redirectTo: 'caja',
    pathMatch: 'full'
  },

  // RUTA NO ENCONTRADA (siempre al final)
  {
    path: '**',
    redirectTo: 'caja'
  }
];