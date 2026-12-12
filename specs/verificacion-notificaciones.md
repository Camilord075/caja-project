# Verificación manual de notificaciones (fase 14)

Sigue estos pasos en producción (https://caja-project.pages.dev). Cada uno dice qué debes ver. Necesitas:
- un **cajero** con turno abierto, en un celular o en una ventana privada;
- un **admin** en un celular Android con Chrome, en un iPhone (iOS 16.4 o posterior) y en un computador. Puedes usar los dispositivos que tengas: con uno basta para cada sección.

El push del sistema no se puede probar automáticamente; la campana y el resaltado sí tienen pruebas E2E.

## 0. Preparación única: llaves VAPID (NOTIF-05.3)

Hazlo **una sola vez**, antes de probar el push en producción. Sin estas llaves, todo funciona menos el aviso del sistema, y la campana dice "Las notificaciones en el dispositivo no están disponibles todavía."

1. **Genera el par** en tu computador, desde la carpeta del proyecto:
   ```bash
   npm run vapid -w api
   ```
   **Debes ver:** dos valores, `VAPID_PUBLIC_KEY` y `VAPID_PRIVATE_KEY`, y los comandos para subirlos.
2. **Súbelos como secretos del Worker** desde la carpeta `api/`. Pega cada valor cuando te lo pida:
   ```bash
   npx wrangler secret put VAPID_PUBLIC_KEY --env production
   npx wrangler secret put VAPID_PRIVATE_KEY --env production
   ```
   **Debes ver:** "Success! Uploaded secret …" dos veces. No pegues la llave privada en ningún otro lado: no va en el repositorio ni en GitHub.
3. **Comprueba:** como admin, abre la campana.
   **Debes ver:** el botón "Activar notificaciones en este dispositivo" (y no "no están disponibles todavía").

Si algún día cambias las llaves, cada admin debe volver a activar las notificaciones en sus dispositivos.

## 1. Campana en la app (NOTIF-02)

1. **Solo para admins:** entra como cajero.
   **Debes ver:** junto al selector de tema, **no** hay campana.
2. **Admin:** entra como admin.
   **Debes ver:** la campana a la izquierda del selector de tema, sin número si no hay nada nuevo.
3. **Egreso del cajero:** como cajero, en **Mi turno → Registrar egreso**, registra "Bolsa de hielo" por **$25.000**.
   **Debes ver** (como admin, en máximo 60 segundos o al volver a la pestaña): la campana con **1** encima.
4. **Lista:** toca la campana.
   **Debes ver:**
   - "Egreso pendiente", "hace un momento" o "hace 1 minuto" y la marca **Nueva**;
   - el texto "$ 25.000 · Bolsa de hielo · <nombre del cajero>";
   - la etiqueta **Pendiente**.
5. **Egreso de un admin:** como admin, abre tu turno y registra un egreso.
   **Debes ver:** ninguna notificación nueva, porque queda aprobado de una vez (NOTIF-01.3).

## 2. Tocar la notificación lleva a la solicitud (NOTIF-04)

1. **Toca la notificación** del paso 1.4.
   **Debes ver:**
   - la campana se cierra y se abre **Pendientes**;
   - el egreso con borde de color y la etiqueta **Nueva**, en el centro de la pantalla;
   - con teclado (computador), el foco ya está en ese egreso;
   - la campana ya no cuenta esa notificación;
   - en la dirección, solo `/admin/pendientes`: al recargar no vuelve a aparecer el aviso.
2. **Resuélvela ahí mismo:** toca **Ver recibo** si tiene foto y luego **Aprobar**.
   **Debes ver:** "Egreso aprobado." y el egreso sale de la lista.
3. **Estado en la campana:** abre la campana.
   **Debes ver:** la notificación con **Aprobada · <tu nombre>**.
4. **Anulación:** como cajero, en **Mi turno**, solicita la anulación de una venta con el motivo "Cobro doble".
   **Debes ver** (como admin): "Solicitud de anulación · Venta #N · $… · Cobro doble · <cajero>"; al tocarla, la anulación resaltada en Pendientes, con **Ver venta**.
5. **Ya revisada por otro admin:** con dos admins (A y B), crea un egreso como cajero. A lo aprueba desde Pendientes. B toca la notificación en su campana.
   **Debes ver** (B): "Esta solicitud ya fue revisada por <A>: aprobada." y la bandeja normal, sin resaltado. En la campana de B, la notificación ya aparece leída con **Aprobada · <A>**.
6. **Marcar todas:** con varias notificaciones nuevas, toca **Marcar todas como leídas**.
   **Debes ver:** desaparecen las marcas **Nueva** y el número de la campana.

## 3. Push en Android con Chrome (NOTIF-03)

1. **Activa:** como admin, abre la campana y toca **Activar notificaciones en este dispositivo**.
   **Debes ver:** Chrome pide permiso **solo después** del toque. Al aceptar: "Notificaciones activadas en este dispositivo." y, al pie de la campana, "Notificaciones activas en este dispositivo." con **Desactivar**.
2. **App cerrada:** cierra Kioski (o bloquea el celular). Como cajero, registra un egreso.
   **Debes ver:** en pocos segundos, una notificación del sistema con el ícono de Kioski, el título "Egreso pendiente" y el texto con monto, concepto y cajero.
3. **Tócala:** **Debes ver:** se abre Kioski en Pendientes con ese egreso resaltado.
4. **App abierta:** con Kioski abierto en otra pantalla (por ejemplo, Tablero), registra otro egreso como cajero.
   **Debes ver:** el aviso del sistema y, en ese momento, el número de la campana sube sin recargar. Al tocar el aviso, Kioski usa la misma ventana (no abre otra) y va a Pendientes.
5. **Permiso bloqueado:** en Chrome, **Configuración del sitio → Notificaciones → Bloquear**, y abre la campana.
   **Debes ver:** "Bloqueadas en el navegador. Para recibirlas, permite las notificaciones…". Vuelve a permitirlas y toca **Activar**.

## 4. Push en iPhone (NOTIF-03.7)

1. **Sin instalar:** abre Kioski en Safari y, como admin, abre la campana.
   **Debes ver:** "Instala Kioski en la pantalla de inicio para recibir notificaciones: en Safari, Compartir → Agregar a inicio (iOS 16.4 o posterior)."
2. **Instala y entra:** Compartir → **Agregar a inicio**, abre Kioski desde el ícono y entra como admin.
   **Debes ver:** la ventana **"Activa las notificaciones"** con el texto "Te avisamos al momento cuando un cajero registre un egreso o pida anular una venta, aunque Kioski esté cerrado." y los botones **Ahora no** y **Activar** (NOTIF-03.10).
3. **Activa:** toca **Activar**.
   **Debes ver:** iOS pide permiso **en ese momento**; al aceptar, "Notificaciones activadas en este dispositivo." En la campana: "Notificaciones activas en este dispositivo."
   Si tocas "No permitir", Kioski te dice que las actives en los ajustes: en el iPhone es **Ajustes → Notificaciones → Kioski → Permitir notificaciones**.
4. **Recibe y toca:** repite los pasos 3.2 y 3.3.
5. **Ahora no:** en otro dispositivo de admin sin notificaciones, toca **Ahora no** en la ventana.
   **Debes ver:** se cierra y no vuelve a aparecer en ese dispositivo durante 7 días; la campana sigue ofreciendo **Activar**.
   **Debes ver:** el aviso en la pantalla bloqueada y, al tocarlo, Kioski en Pendientes con la solicitud resaltada.

## 5. Push en el computador (Chrome, Edge o Firefox)

1. **Activa** desde la campana y acepta el permiso.
2. **Con la pestaña cerrada o en segundo plano**, registra un egreso como cajero.
   **Debes ver:** el aviso del sistema operativo; al hacer clic, la pestaña de Kioski pasa al frente (o se abre una) en Pendientes con el egreso resaltado y enfocado.
3. **Sin sesión (NOTIF-04.3):** con el push activo, abre las herramientas del navegador (F12) → **Application → Local Storage → caja-project.pages.dev** y borra la clave `caja:refresh`; cierra la pestaña. Así la sesión queda vencida, pero el navegador sigue suscrito. Registra un egreso como cajero y haz clic en el aviso.
   **Debes ver:** la pantalla de ingreso y, al entrar, Pendientes con el egreso resaltado.

## 6. Dejar de recibir (NOTIF-03.8)

1. **Desactivar:** en la campana, toca **Desactivar**.
   **Debes ver:** "Notificaciones desactivadas en este dispositivo." Registra un egreso como cajero: no llega aviso del sistema, pero la campana sí lo muestra.
2. **Cerrar sesión:** activa de nuevo, toca **Cerrar sesión** en el menú y registra un egreso como cajero.
   **Debes ver:** ese dispositivo ya no recibe el aviso.
3. **Admin que pasa a cajero:** como superadmin, cambia el rol de un admin con push activo a **cajero**, y registra un egreso con otro cajero.
   **Debes ver:** a ese dispositivo no le llega el aviso, y al entrar con esa cuenta no hay campana.

## 7. Reinicio de datos (NFR-13.6)

Si corres el workflow de reinicio, **debes ver:** la campana vacía ("No tienes notificaciones") y los dispositivos siguen suscritos: el siguiente egreso de un cajero vuelve a llegar como aviso.
