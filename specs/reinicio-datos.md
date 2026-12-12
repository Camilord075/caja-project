# Reinicio de datos de prueba en producción (NFR-13)

El workflow **Reiniciar datos de producción** borra los datos de operación y deja la app lista para empezar en limpio.

| Se borra | Se conserva |
| --- | --- |
| Ventas, ítems y pagos | Perfiles (nombre, rol, estado) |
| Turnos | Usuarios y contraseñas |
| Egresos, ingresos y devoluciones | **Toda la auditoría** |
| Productos, su inventario y sus promociones | La configuración de la app y de los buckets |
| Fotos de productos y recibos | Los dispositivos con notificaciones activadas (suscripciones push) |
| Notificaciones de la campana | |

Al terminar:
- la siguiente venta es la **#1**;
- la auditoría recibe un registro **"Reinicio completo de datos"** que dice quién lo lanzó, cuándo, en qué corrida y cuánto se borró.

---

## 1. Preparación (una sola vez)

En GitHub, entra al repositorio **caja-project → Settings**.

1. **Crear el entorno:** ve a **Environments → New environment** y nómbralo exactamente `reinicio`.
2. **Ponerte como aprobador:** en ese entorno marca **Required reviewers**, agrégate y guarda (**Save protection rules**). Así nadie puede borrar sin tu aprobación.
3. **Agregar los secretos:** en el mismo entorno, ve a **Environment secrets → Add secret**:
   - `RESPALDO_CLAVE`: una frase larga, por ejemplo cuatro o cinco palabras al azar. **Guárdala en tu gestor de contraseñas**: sin ella no se puede abrir el respaldo, y GitHub no te la vuelve a mostrar.
   - `SUPABASE_ACCESS_TOKEN` y `SUPABASE_DB_PASSWORD`: los mismos valores que usa el despliegue. Si ya están en **Settings → Secrets and variables → Actions**, a nivel de repositorio, no hace falta repetirlos.
4. **Revisar la variable:** comprueba que `SUPABASE_PROJECT_REF` aparece en **Secrets and variables → Actions → Variables**. Ya la usa el despliegue.

## 2. Ensayo sin riesgo (recomendado la primera vez)

1. Ve a **Actions → Reiniciar datos de producción → Run workflow**.
2. En la confirmación escribe cualquier cosa distinta de `REINICIAR`, por ejemplo `prueba`, y lánzalo.
   **Debes ver:**
   - el job **Confirmar** en rojo, con "Confirmación incorrecta. No se borró nada.";
   - que **no** te pide aprobación;
   - que el job **Respaldar y reiniciar** no corre.

## 3. Reinicio real

1. **Elige un momento en que nadie esté vendiendo.** Los turnos abiertos desaparecen, y un carrito a medio armar se rechazará al cobrar.
2. **Lánzalo:** en **Actions → Reiniciar datos de producción → Run workflow** escribe `REINICIAR`, deja el alcance en `todo` y lánzalo.
3. **Apruébalo:** GitHub muestra **Review deployments** en la corrida. Revisa que sea la tuya y aprueba el entorno `reinicio`.
4. **Espera a que termine.** Los pasos van en este orden:
   1. **Respaldar datos y archivos:** si falla aquí, **no se borró nada**.
   2. **Guardar el respaldo cifrado (7 días).**
   3. **Vaciar tablas:** en una sola transacción; si falla, no queda nada a medias.
   4. **Borrar archivos.**
   5. **Comprobar que los buckets siguen y quedaron vacíos.**
5. **Revisa el resumen de la corrida.** Muestra cuántas filas se borraron de cada tabla y el nombre del artefacto `respaldo-<número>`.
6. **Descarga el respaldo**, en **Artifacts** al final de la corrida, y guárdalo con tu clave si quieres conservarlo más de 7 días.

**Si falló el paso "Borrar archivos" o la comprobación**, las tablas ya están vacías. Lanza el workflow de nuevo con `REINICIAR` y el alcance `solo_archivos`: solo borra los archivos que quedaron, sin tocar las tablas ni volver a respaldar.

## 4. Verificar el resultado en la app

1. **Auditoría (admin):** el primer registro dice **"Reinicio completo de datos por @tu-usuario · N ventas, N productos, N turnos, … borrados"**. Los registros anteriores siguen ahí.
2. **Tablero:** con el rango "Este mes", todo en $0 y sin ventas.
3. **Productos e Inventario:** las listas están vacías y no queda ninguna promoción.
4. **Usuarios (superadmin):** los mismos usuarios, roles y estados de antes. Todos entran con su contraseña de siempre.
5. **Turnos:** el historial está vacío. Un cajero que entra ve **Abrir turno**.

## 5. Después del reinicio

1. **Crea el catálogo real** en **Productos → Nuevo producto**. Usa **Existencias iniciales** o, después, **Inventario → Entrada**.
2. **Abre los turnos con la base real** y empieza a vender. La primera venta será la **#1**.

---

## Restaurar un respaldo (solo si hiciera falta)

Necesitas el archivo `respaldo-<número>.tar.gz.gpg`, la clave `RESPALDO_CLAVE` y una terminal en el proyecto con `supabase link` hecho.

1. **Descifrar** (pide la clave): `gpg -d respaldo-<número>.tar.gz.gpg | tar xz`
2. **Restaurar las tablas**, que deben estar vacías. El archivo `respaldo/datos.sql` trae **todas** las tablas de `public`, incluidos perfiles y auditoría, que nunca se borraron. Por eso hay que restaurar solo las tablas reiniciadas: ventas, ítems, pagos, turnos, movimientos, productos e inventario. Con `psql "<URL de conexión de Supabase>"`, carga solo las secciones `COPY` de esas tablas.
3. **Restaurar las fotos y los recibos:**
   ```sh
   npx supabase storage cp -r respaldo/productos ss:/// --experimental --linked
   npx supabase storage cp -r respaldo/recibos ss:/// --experimental --linked
   ```

Si llegas a necesitarlo, pídemelo y lo hacemos juntos: restaurar sobre datos nuevos puede chocar con los consecutivos de las ventas.
