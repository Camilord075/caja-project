# Verificación manual: Inventario (INV-01 a INV-06)

Guía para comprobar a mano cada caso de uso del inventario en la app. Cada paso dice qué hacer y qué debes ver. Si algo no coincide, anota el número del paso.

## Antes de empezar

Necesitas dos usuarios: un **admin** (o superadmin) y un **cajero**. Lo más cómodo es usar dos navegadores distintos, o una ventana normal y una privada, uno por usuario.

**Para probar en local**, en tres terminales:

```sh
npx supabase start   # base de datos local
npm run dev:api      # microservicio en http://localhost:8787
npm run dev:web      # app en http://localhost:5173
```

Los datos de ejemplo ya traen 50 existencias en cada producto.

**En producción**, primero haz el paso 0.

---

## Paso 0 — Cargar las existencias después del despliegue (INV-01.4)

Al desplegar, **todos los productos quedan en 0** y no se pueden vender hasta cargarles unidades.

1. Entra como admin y abre **Inventario** en el menú.
   **Debes ver:** todos los productos con `0` y la insignia **Agotado**.
2. En cada producto que vayas a vender, toca **Entrada**, escribe las unidades que tienes, por ejemplo `20`, y toca **Guardar**.
   **Debes ver:** el aviso "Entrada registrada: «Producto» quedó en 20." y el número actualizado en la fila.
3. Activa **Solo agotados** para encontrar los que falten.
   **Debes ver:** solo los productos que siguen en 0.

---

## INV-01 — Existencias por producto

1. Como admin, ve a **Productos → Nuevo producto**. Llena nombre, categoría y precio, y en **Existencias iniciales** escribe `3`. Guarda.
   **Debes ver:** el producto en la lista. En **Inventario** aparece con `3`.
2. Crea otro producto sin llenar **Existencias iniciales**.
   **Debes ver:** en **Inventario** aparece con `0` y **Agotado**.
3. Abre el primer producto con **Editar**.
   **Debes ver:** "Existencias: 3" en solo lectura, sin campo para cambiarlo, y el enlace **Gestionar en Inventario**.

## INV-02 — Entradas y ajustes (solo admin)

1. En **Inventario**, toca **Entrada** en el producto de 3. Escribe `2` y una nota, por ejemplo "Horneada de la tarde".
   **Debes ver:** antes de guardar, "Existencias: 3 → 5". Al guardar, la fila muestra `5`.
2. Abre **Entrada** y deja la cantidad vacía o en `0`.
   **Debes ver:** **Guardar** deshabilitado.
3. Toca **Ajuste**. En **Conteo físico** escribe `5`.
   **Debes ver:** "Sin cambio" y **Guardar** deshabilitado.
4. Cambia el conteo a `4`.
   **Debes ver:** "Faltan 1 (−1)". **Guardar** sigue deshabilitado hasta que escribas un **Motivo** de al menos 3 letras, por ejemplo "Se quemó uno".
5. Guarda.
   **Debes ver:** la fila con `4`.
6. Prueba un conteo mayor, por ejemplo `6`, y cancela.
   **Debes ver:** "Sobran 2 (+2)".
7. Ve a **Auditoría** y filtra por **Entrada de inventario** y por **Ajuste de inventario**.
   **Debes ver:** "Entrada de inventario · Producto: +2 (3 → 5) · Horneada de la tarde" y "Ajuste de inventario · Producto: 5 → 4 (−1) · Se quemó uno", con tu usuario.

## INV-03 — Historial de movimientos

1. En **Inventario**, toca **Historial** del producto.
   **Debes ver**, del más reciente al más antiguo:
   - **Ajuste −1**, quedan 4, con el motivo;
   - **Entrada +2**, quedan 5, con la nota;
   - **Entrada +3**, quedan 3, "Existencias iniciales".

   Cada fila lleva fecha y usuario.
2. Más adelante, después de vender y anular (INV-04 e INV-05), vuelve al historial.
   **Debes ver:** "Venta #N" en negativo y "Anulación venta #N" en positivo.

## INV-04 — Tope de venta

1. Como **cajero**, abre turno y ve a **Venta**. Busca el producto, que tiene 4.
   **Debes ver:** la tarjeta **no** muestra cuántas unidades quedan.
2. Toca la tarjeta una vez, agrega una unidad con **Rebaja** (por ejemplo $4.000) y toca la tarjeta dos veces más.
   **Debes ver:** 4 unidades en total, en dos líneas: precio establecido ×3 y rebaja ×1.
3. Toca la tarjeta otra vez.
   **Debes ver:** el aviso "Solo quedan 4 unidades de «Producto»." y el carrito sigue en 4.
4. Toca **Rebaja** otra vez.
   **Debes ver:** el mismo aviso y el diálogo no se abre.
5. Abre el carrito y toca **+**, o escribe `9` en la cantidad.
   **Debes ver:** el aviso y la cantidad sin cambiar. Bajar con **−** sí funciona.
6. Deja 4 unidades y **cobra**.
   **Debes ver:** "Venta #N registrada".
7. Busca un producto con 0 y tócalo.
   **Debes ver:** "No quedan unidades de «Producto»." y no se agrega.
8. **Caso de choque (opcional):**
   1. El cajero agrega 2 unidades de un producto que tiene 2, pero no cobra todavía.
   2. Mientras tanto, el admin hace un **Ajuste** de ese producto a `1`.
   3. El cajero toca **Cobrar → Confirmar cobro**.

   **Debes ver:**
   - el aviso "No hay suficientes unidades de «Producto». Quedan 1.";
   - el cobro se cierra y el carrito se conserva;
   - la línea dice "Queda 1 unidad de «Producto». Ajusta la cantidad." y **Cobrar** queda deshabilitado hasta que bajes a 1.

## INV-05 — Anulaciones y devoluciones

1. Como cajero, en **Mi turno**, solicita la anulación de la venta del paso INV-04.6.
   **Debes ver:** en **Inventario**, el producto sigue en `0`. La solicitud no devuelve unidades.
2. Como admin, en **Pendientes**, **rechaza** la solicitud con un motivo.
   **Debes ver:** el producto sigue en `0`.
3. El cajero la solicita de nuevo y el admin la **aprueba**.
   **Debes ver:** el producto vuelve a `4` y el historial muestra "Anulación venta #N +4".
4. **Anulación directa:** en **Turnos**, el admin abre el turno abierto del cajero y, en una venta, toca **Anular venta** con un motivo.
   **Debes ver:** las unidades de esa venta vuelven al inventario.
5. **Devolución:** la venta es de un turno ya cerrado. El cajero, en **Mi turno → Registrar egreso**, marca **Es una devolución de una venta anterior** y busca el número de la venta.
   **Debes ver:** las existencias **no** cambian. Si el producto regresó físicamente, el admin registra una **Entrada**.

## INV-06 — Pestaña Inventario

1. Como **cajero**, abre **Inventario** en el menú. No hace falta tener turno abierto.
   **Debes ver:**
   - solo productos activos, con sus existencias;
   - **Agotado** en los que tienen 0;
   - ningún botón de Entrada, Ajuste ni Historial.
2. Prueba el buscador sin tildes (por ejemplo `limon` encuentra "Jugo de limón"), el filtro **Categoría** y **Solo agotados**.
   **Debes ver:** la lista filtrada en cada caso.
3. Como **admin**, abre **Inventario**.
   **Debes ver:** también los productos inactivos, con la insignia **Inactivo**, y en cada fila **Entrada**, **Ajuste** e **Historial**.
4. Después de una venta o de una entrada, vuelve a la pestaña.
   **Debes ver:** las existencias actualizadas sin recargar la página.

## Exportar a Excel (REP-04.6)

1. Como admin, en **Exportar**, descarga el rango de hoy.
   **Debes ver:**
   - la hoja **Inventario**, con un movimiento por fila: fecha, producto, tipo, cantidad, existencias después, usuario, nota y venta;
   - la hoja **Existencias**, con las existencias actuales de cada producto.
2. Descarga un rango sin ventas ni movimientos, por ejemplo de hace un año.
   **Debes ver:** el aviso "No hay datos en ese rango" aunque haya productos con existencias.

## Seguridad (INV-01.3, INV-02.4)

1. Como cajero, escribe a mano la dirección `/inventario`.
   **Debes ver:** la pestaña en solo lectura.
2. Las entradas, los ajustes y el historial los rechaza también el servidor para el cajero (responde 403). Las pruebas automáticas lo cubren; no hace falta probarlo a mano.
