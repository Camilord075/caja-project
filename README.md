# Caja: ventas y cuadre de caja

PWA para registrar ventas, controlar egresos y cuadrar la caja por turno, pensada para celulares y tablets. Corre en planes gratuitos, sin tarjeta de crédito.

- **Especificaciones:** [`specs/requirements.md`](specs/requirements.md), [`specs/design.md`](specs/design.md) y [`specs/tasks.md`](specs/tasks.md).
- **Moneda:** pesos colombianos sin decimales. **Zona horaria:** America/Bogota.

## Contenido

1. [Cómo está armada](#1-cómo-está-armada)
2. [Desarrollo local](#2-desarrollo-local)
3. [Pruebas](#3-pruebas)
4. [Despliegue en planes gratuitos](#4-despliegue-en-planes-gratuitos)
5. [Instalar la app en el celular](#5-instalar-la-app-en-el-celular)
6. [Operación del día a día](#6-operación-del-día-a-día)
7. [Actualizar la app](#7-actualizar-la-app)
8. [Solución de problemas](#8-solución-de-problemas)
9. [Seguridad](#9-seguridad)

---

## 1. Cómo está armada

```
Celular (PWA)  ──HTTPS──►  caja-api (Cloudflare Worker)  ──►  Supabase (Auth, Postgres, Storage)
     ▲                                                           │
     └── archivos de la app: Cloudflare Pages      fotos públicas de productos (CDN) ──┘
```

| Carpeta | Qué hay |
| --- | --- |
| `web/` | La PWA (React 18, Vite, Tailwind). Solo habla con la API. |
| `api/` | Microservicio `caja-api` (Hono en Cloudflare Workers). Valida, traduce errores y llama a Supabase. |
| `shared/` | Lógica y tipos compartidos: formato COP, validación de pagos, esquemas y catálogo de errores. |
| `supabase/` | Migraciones (esquema, permisos RLS, funciones de caja), pruebas pgTAP y datos de prueba (`seed.sql`). |
| `e2e/` | Pruebas de punta a punta con Playwright. |
| `scripts/` | `crear-superadmin.mjs` y `preparar-local.mjs`. |

Las reglas importantes (permisos por rol, cálculo del efectivo esperado, cierre ciego, anulaciones) viven en Postgres. La API y la app solo las usan.

---

## 2. Desarrollo local

### Requisitos

| Programa | Versión | Para qué |
| --- | --- | --- |
| [Node.js](https://nodejs.org) | 22 o superior | Todo el proyecto |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | reciente, **abierto** | Supabase local |
| Git | cualquiera | Clonar el repositorio |

La CLI de Supabase y la de Cloudflare (`wrangler`) se instalan con el proyecto: no hace falta instalarlas aparte.

### Paso a paso

```bash
git clone <url-del-repositorio> caja
cd caja
npm install

npx supabase start          # levanta Postgres, Auth y Storage en Docker (la primera vez tarda varios minutos)
npx supabase db reset       # aplica las migraciones y carga los datos de prueba
npm run preparar:local      # crea api/.dev.vars y web/.env.local con la configuración local
```

En dos terminales:

```bash
npm run dev:api             # API en http://localhost:8787  (prueba: http://localhost:8787/v1/salud)
npm run dev:web             # App en http://localhost:5173
```

### Usuarios de prueba

Todos tienen la clave `clave1234`:

| Usuario | Rol |
| --- | --- |
| `super` | superadmin |
| `admin1` | admin |
| `cajero1`, `cajero2` | cajero |

La semilla trae además 8 productos en 3 categorías.

### Útiles

| Comando | Qué hace |
| --- | --- |
| `npx supabase db reset` | Deja la base limpia otra vez (migraciones y semilla) |
| http://localhost:54323 | Supabase Studio: ver tablas, auditoría y usuarios |
| `npx supabase stop` | Apaga Supabase local |
| `npm run gen:types` | Regenera los tipos de la base de datos tras cambiar una migración |

---

## 3. Pruebas

Supabase local debe estar corriendo (`npx supabase start`).

| Comando | Qué prueba |
| --- | --- |
| `npm run verificar` | Tipos, lint y pruebas unitarias e integración (shared, api y web) |
| `npm run test:db` | pgTAP: permisos RLS, cálculo del esperado, ventas, anulaciones, superadmin, auditoría |
| `npm run test:e2e` | Playwright en celular (Pixel 7) y escritorio, incluido el "día completo". **Reinicia la base local.** |
| `npm run build` | Compila todo, con TypeScript estricto |

Antes de la primera corrida de `test:e2e`: `npx playwright install chromium`.

---

## 4. Despliegue en planes gratuitos

Vas a crear tres cosas, todas gratuitas y sin tarjeta:

1. **Supabase:** la base de datos, los usuarios y las fotos.
2. **Cloudflare Worker:** la API (`caja-api`).
3. **Cloudflare Pages:** la app.

Necesitas el repositorio en tu computador con `npm install` hecho, y, para Pages, el repositorio subido a GitHub.

> **Dato que vas a necesitar varias veces:** anota la *Project URL* y las llaves de Supabase (paso 4.1) y la URL de la API (paso 4.3).

### 4.1 Crear el proyecto en Supabase

1. Entra a <https://supabase.com>, regístrate (puede ser con GitHub) y crea una organización con el plan **Free**.
2. **New project:**
   - **Name:** `caja`.
   - **Database Password:** una contraseña fuerte. Guárdala; la pide el paso 4.2.
   - **Region:** `East US (North Virginia)` o `South America (São Paulo)`. La más cercana a Colombia da menos demora.
3. Espera a que termine de crearse (1 a 2 minutos).
4. **Authentication → Sign In / Providers:**
   - **Email:** habilitado. *No lo apagues: es el que usa el login con usuario.*
   - **Confirm email:** **apagado**.
   - **Allow new users to sign up:** **apagado**. Los usuarios solo los crea el superadmin desde la app.
   - **Minimum password length:** `8`.
5. **Authentication → Rate Limits:** sube **"Rate limit for sign-ins and sign-ups"** a 150 por 5 minutos o más. Todos los inicios de sesión llegan desde los servidores de Cloudflare, así que comparten el límite.
6. **Project Settings → API Keys**, pestaña **"Legacy anon, service_role API keys"**. Anota:
   - **Project URL** (en *Project Settings → Data API*, se ve como `https://abcdxyz.supabase.co`): será `SUPABASE_URL`.
   - **anon public:** será `SUPABASE_ANON_KEY`.
   - **service_role secret:** será `SUPABASE_SERVICE_ROLE_KEY`. **Es secreta:** da acceso total a la base de datos.
   - El **Reference ID** del proyecto (en *Project Settings → General*), para el paso 4.2.

### 4.2 Aplicar las migraciones

Desde la carpeta del proyecto:

```bash
npx supabase login                               # abre el navegador para autorizar la CLI
npx supabase link --project-ref <REFERENCE_ID>   # pide la Database Password del paso 4.1
npx supabase db push                             # crea tablas, permisos, funciones y buckets
```

`db push` **no** carga los datos de prueba (`seed.sql`): en producción la base empieza vacía.

Para comprobarlo: en el panel, **Table Editor** debe mostrar `perfiles`, `productos`, `turnos`, `ventas`, etc., y **Storage** los buckets `productos` (público) y `recibos` (privado).

### 4.3 Desplegar la API en Cloudflare Workers

1. Crea una cuenta en <https://dash.cloudflare.com/sign-up> (plan Free).
2. Desde la carpeta del proyecto:

   ```bash
   cd api
   npx wrangler login                                        # autoriza en el navegador
   npx wrangler secret put SUPABASE_URL --env production
   npx wrangler secret put SUPABASE_ANON_KEY --env production
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY --env production
   cd ..
   npm run deploy:api
   ```

   Cada `secret put` pide el valor. Pégalo y presiona Enter: así no queda en ningún archivo.

   **Notificaciones push (opcional, NOTIF):** `npm run vapid -w api` genera un par de llaves VAPID; súbelas con `npx wrangler secret put VAPID_PUBLIC_KEY --env production` y `VAPID_PRIVATE_KEY`. Sin ellas todo funciona menos el aviso del sistema. Pasos completos en `specs/verificacion-notificaciones.md`.
3. Al terminar, wrangler muestra la URL de la API, del tipo `https://caja-api.<tu-subdominio>.workers.dev`. Ábrela con `/v1/salud` al final: debe responder `{"ok":true}`.

### 4.4 Desplegar la app en Cloudflare Pages

**Opción A: conectada a GitHub (recomendada).** Cada push a `main` despliega solo.

1. En Cloudflare: **Workers & Pages → Create application** y entra por **Pages**: en el panel nuevo suele ser el enlace **"Looking to deploy Pages? Get started"**, abajo. Luego **Connect to Git** y elige el repositorio.
   > Si el formulario muestra un campo **"Deploy command"** (`npx wrangler deploy`), estás en el de **Workers**: sal y busca el de Pages, o usa la opción B.
2. Configuración de compilación:

   | Campo | Valor |
   | --- | --- |
   | Framework preset | `None` |
   | Build command | `npm run build -w web` |
   | Build output directory | `web/dist` |
   | Root directory | *(vacío)* |

3. **Environment variables (Production):**
   - `VITE_API_URL` = `https://caja-api.<tu-subdominio>.workers.dev/v1` (la URL del paso 4.3 **con `/v1`**).
   - `NODE_VERSION` = `22`.
4. **Save and Deploy.** Al final verás la URL de la app, por ejemplo `https://caja-xyz.pages.dev`.

**Opción B: subida directa desde tu computador.**

```bash
VITE_API_URL=https://caja-api.<tu-subdominio>.workers.dev/v1 npm run build -w web
npx wrangler pages deploy web/dist --project-name caja
```

### 4.5 Autorizar la app en la API (CORS)

La API solo atiende a los orígenes que conoce. Edita `api/wrangler.toml` y pon la URL de Pages del paso 4.4, sin `/` al final:

```toml
[env.production.vars]
ORIGENES_PERMITIDOS = "https://caja-xyz.pages.dev"
```

Si usas también un dominio propio, sepáralos con coma. Luego vuelve a desplegar la API:

```bash
npm run deploy:api
```

> Si la API usa un dominio propio, que no sea `*.workers.dev`, agrégalo también a `connect-src` en [`web/public/_headers`](web/public/_headers).

### 4.6 Crear el superadmin inicial

Desde la carpeta del proyecto. `read -s` pide la llave sin mostrarla ni guardarla en el historial (funciona en zsh, la terminal de Mac, y en bash):

```bash
export SUPABASE_URL=https://abcdxyz.supabase.co
printf "service_role: "; read -s SUPABASE_SERVICE_ROLE_KEY; export SUPABASE_SERVICE_ROLE_KEY; echo
npm run crear-superadmin
unset SUPABASE_SERVICE_ROLE_KEY
```

El script pide el usuario (por ejemplo `dueno`), el nombre y una clave temporal de mínimo 8 caracteres.

### 4.7 Primer ingreso

1. Abre la URL de Pages y entra con el superadmin y la clave temporal. La app obliga a cambiarla.
2. En **Usuarios**, crea a los administradores y a los cajeros. Cada uno entra con su clave temporal y la cambia.
3. Un admin crea los **Productos**, con foto si quieres.
4. Prueba un turno completo: abrir, vender, cerrar.

---

## 5. Instalar la app en el celular

**Android (Chrome):**

1. Abre la URL de la app en Chrome.
2. Menú **⋮** → **Instalar app** (o **Agregar a la pantalla principal**).
3. La app aparece como "Caja" con su ícono y abre en pantalla completa, sin barra del navegador.

**iPhone / iPad (Safari):**

1. Abre la URL en **Safari**: otros navegadores en iOS no permiten instalar.
2. Botón **Compartir** → **Agregar a inicio** → **Agregar**.

**Lista de verificación después de instalar:**

- [ ] El ícono "Caja" aparece en la pantalla de inicio.
- [ ] Abre sin la barra de direcciones.
- [ ] Inicias sesión y, al cerrar y abrir la app, sigues dentro.
- [ ] Una foto tomada con la cámara al crear un producto o un egreso se sube bien.
- [ ] Un cobro típico (1 a 3 productos, efectivo) toma menos de 15 segundos.

Cuando publiques una versión nueva, la app muestra "Hay una nueva versión" con el botón **Actualizar**. Si hay un cobro abierto, espera a que termine.

---

## 6. Operación del día a día

### Límites de los planes gratuitos

| Servicio | Límite | Con esta app |
| --- | --- | --- |
| Supabase: base de datos | 500 MB | Un mes de ventas usa unos pocos MB |
| Supabase: archivos | 1 GB | Cada foto queda en ~40–100 KB |
| Supabase: transferencia | 5 GB/mes | Las fotos quedan en caché del celular |
| Cloudflare Workers | 100.000 peticiones/día | Un dispositivo usa unas 1.500 al día |
| Cloudflare Pages | 500 compilaciones/mes | Una por cada despliegue |

### El proyecto de Supabase se pausa si no se usa

Supabase Free **pausa el proyecto tras 7 días sin actividad**. Con uso diario no pasa. Si pasa, la app muestra errores de conexión: entra al panel de Supabase, abre el proyecto y presiona **Restore project**. Los datos no se pierden.

### Respaldos

El plan Free no incluye respaldos descargables. Haz uno a mano, por ejemplo cada semana:

- **Desde la app:** un admin entra a **Exportar** y descarga el Excel del mes. Trae ventas, ítems, pagos, movimientos y turnos.
- **Completo, desde la terminal:** `npx supabase db dump --linked -f respaldo.sql`. Pide la Database Password.

---

## 7. Actualizar la app

### 7.1 Automático con GitHub Actions (recomendado)

El workflow [`.github/workflows/ci-cd.yml`](.github/workflows/ci-cd.yml) hace todo al subir cambios a `main`:

| Si cambia… | El workflow… |
| --- | --- |
| cualquier cosa | Corre las pruebas: tipos, lint, Vitest, pgTAP y build. **Si fallan, no despliega nada.** |
| `supabase/migrations/` | Aplica las migraciones nuevas a Supabase de producción (`supabase db push`) |
| `api/` o `shared/` | Despliega la API en Cloudflare Workers, después de las migraciones |
| `web/` o `shared/` | Compila y despliega la app en Cloudflare Pages, después de la API |

En los pull requests hacia `main` solo corre las pruebas. Para desplegar todo a mano: **Actions → CI/CD → Run workflow**.

**Configuración, una sola vez:**

1. **Token de Cloudflare.** En <https://dash.cloudflare.com/profile/api-tokens> → **Create Token** → **Create Custom Token**:
   - Permisos: *Account → Workers Scripts → Edit* y *Account → Cloudflare Pages → Edit*.
   - Account Resources: tu cuenta.

   Copia el token. Tu **Account ID** aparece en la página de inicio de Workers & Pages (columna derecha).
2. **Token de Supabase.** En <https://supabase.com/dashboard/account/tokens> → **Generate new token**. Ten a mano también la **Database Password** del proyecto (la del paso 4.1).
3. **En GitHub**, en el repositorio:
   - **Settings → Environments → New environment** → `produccion`.
   - Dentro de `produccion`, en **Environment secrets**, agrega:

     | Secreto | Valor |
     | --- | --- |
     | `CLOUDFLARE_API_TOKEN` | El token del punto 1 |
     | `CLOUDFLARE_ACCOUNT_ID` | Tu Account ID de Cloudflare |
     | `SUPABASE_ACCESS_TOKEN` | El token del punto 2 |
     | `SUPABASE_DB_PASSWORD` | La Database Password |

   - En **Settings → Secrets and variables → Actions → Variables** (o como *Environment variables* de `produccion`), agrega:

     | Variable | Ejemplo |
     | --- | --- |
     | `SUPABASE_PROJECT_REF` | El Reference ID del proyecto (*Project Settings → General*) |
     | `VITE_API_URL` | `https://caja-api.<tu-subdominio>.workers.dev/v1` |
     | `CLOUDFLARE_PAGES_PROJECT` | El nombre del proyecto de Pages, por ejemplo `caja-project` |

4. **Si conectaste Pages a GitHub** (opción A del paso 4.4), desactiva sus compilaciones automáticas para que no despliegue dos veces. En Cloudflare: proyecto de Pages → **Settings → Builds & deployments → Configure Production deployments** → desactiva *Enable automatic production branch deployments*. A partir de ahí despliega solo el workflow.
5. Opcional: en el environment `produccion`, activa **Required reviewers** para aprobar cada despliegue antes de que se ejecute.

Los secretos de la API (`SUPABASE_URL` y las llaves) siguen guardados en Cloudflare. El workflow no los necesita ni los borra.

### 7.2 A mano

```bash
git pull
npm install
npx supabase db push        # solo si hay migraciones nuevas
npm run deploy:api          # si cambió algo en api/ o en shared/
VITE_API_URL=https://caja-api.<tu-subdominio>.workers.dev/v1 npm run build -w web
npx wrangler pages deploy web/dist --project-name caja-project   # si cambió algo en web/ o en shared/
```

---

## 8. Solución de problemas

| Síntoma | Causa probable | Solución |
| --- | --- | --- |
| La app no carga datos y la consola muestra un 403 de la API | El origen de la app no está en `ORIGENES_PERMITIDOS` | Paso 4.5 y `npm run deploy:api` |
| "Usuario o contraseña incorrectos" con datos correctos | El proveedor **Email** está apagado en Supabase | Paso 4.1, punto 4: el proveedor Email debe estar habilitado |
| "Algo salió mal" al iniciar sesión varias veces seguidas | Límite de inicios de sesión de Supabase | Paso 4.1, punto 5 |
| "Sin conexión" en todo | Proyecto de Supabase pausado o API caída | Panel de Supabase → **Restore project**; abre `https://caja-api…/v1/salud` |
| `/v1/salud` responde pero todo lo demás da error | Faltan los secretos de la API | Revisa con `cd api && npx wrangler secret list --env production` |
| La app muestra una versión vieja | El service worker guarda la versión anterior | Espera el aviso "Hay una nueva versión", o cierra y abre la app |
| `npx supabase start` falla | Docker no está abierto | Abre Docker Desktop y espera a que diga "running" |

---

## 9. Seguridad

- La llave `service_role` da acceso total a la base de datos. Solo vive como **secreto del Worker** (`wrangler secret put`) y en la terminal durante `crear-superadmin`. **Nunca** va en el frontend, en un archivo versionado ni en un chat.
- `api/.dev.vars` y `web/.env.local` están en `.gitignore` y solo tienen llaves de demostración locales.
- Si una llave se filtra: en Supabase, **Project Settings → API Keys**, genera una nueva (*Roll*). Luego actualízala con `npx wrangler secret put … --env production` y redespliega la API.
- Los permisos por rol se aplican en Postgres (RLS y funciones). Aunque alguien llame a la API directamente, un cajero no puede aprobar egresos, anular ventas ni ver turnos ajenos.
