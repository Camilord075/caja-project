# Verificación manual: tema claro y oscuro (NFR-14)

Pasos para comprobar a mano el tema en un **celular** y en un **computador**. Si algo no coincide, anota el número del paso.

> Si ya tenías la app instalada, toca **Actualizar** cuando aparezca el aviso de nueva versión, o cierra y vuelve a abrir la app.

## 1. Sigue al dispositivo (NFR-14.2)
1. Pon el celular en **modo claro**: Ajustes → Pantalla → Claro, en Android o iPhone.
2. Abre la app.
   **Debes ver:**
   - fondo claro (casi blanco), letras oscuras y el botón **Ingresar** en morado pastel con letra oscura;
   - la barra de estado del celular también clara.
3. Sin cerrar la app, cambia el celular a **modo oscuro**.
   **Debes ver:** la app cambia sola a oscuro, sin recargar.

## 2. Sin destello al abrir (NFR-14.5)
1. Con el celular en modo claro, cierra la app del todo y ábrela otra vez.
   **Debes ver:** desde el primer instante en claro, sin un parpadeo oscuro.
2. Repite en modo oscuro.
   **Debes ver:** sin un parpadeo claro.

## 3. Selector en el menú (NFR-14.3, NFR-14.4)
1. Entra con cualquier usuario y abre el **Menú**.
   **Debes ver:** el bloque **Tema** con **Sistema**, **Claro** y **Oscuro**, con "Sistema" marcado y debajo "Ahora: claro" u "Ahora: oscuro".
2. Toca **Oscuro** con el celular en claro.
   **Debes ver:** la app cambia de inmediato y el texto "Ahora: …" desaparece.
3. Cierra la app y vuelve a abrirla, o recarga en el computador.
   **Debes ver:** sigue en oscuro, también en la pantalla de ingreso si cierras sesión.
4. Cambia el tema del celular.
   **Debes ver:** la app **no** cambia, porque elegiste Oscuro a mano.
5. Vuelve a **Sistema**.
   **Debes ver:** la app retoma el tema del celular y vuelve a seguir sus cambios.
6. En el computador, prueba el selector con el teclado: Tab hasta "Tema" y luego las flechas.
   **Debes ver:** la selección se mueve y el tema cambia con cada flecha.

La elección es **por dispositivo**: en otro celular, o en otro navegador del computador, empieza en "Sistema".

## 4. Acento morado y colores de estado (NFR-14.6, NFR-14.7)
En los **dos** temas, revisa:
1. **Botones principales** (Cobrar, Ingresar, Guardar): morado pastel con letra oscura; al pasar el mouse, un poco más intenso.
2. **Acento como texto:** enlaces, la categoría activa en Venta, la línea de rebaja y la cantidad en las tarjetas, todos en morado y legibles. En claro, el morado del texto es más oscuro que el de los botones.
3. **Foco:** al navegar con Tab en el computador, el contorno de foco es morado y se ve bien sobre el fondo.
4. **Colores de estado:** siguen con su color de siempre.
   - **Verde:** "Activo" y "Cuadrado";
   - **Rojo:** "Agotado", "Faltante", errores y "Cerrar sesión";
   - **Ámbar:** "Sobrante" y avisos.
5. **Nada de verde menta** en botones ni enlaces.

## 5. Icono de la app (NFR-14.9)
1. Desinstala la app y vuelve a instalarla, o mira el icono en "Agregar a inicio".
   **Debes ver:** el detalle superior del icono en morado, no en verde.

## 6. Legibilidad (NFR-14.8)
Recorre en modo claro Venta, Cobrar, Mi turno, Inventario, Pendientes, Tablero y Auditoría.

**Debes ver:** todo el texto legible, incluido el gris de las ayudas; los campos con su borde visible, y los avisos y las insignias con buen contraste.

El contraste exacto lo verifica la prueba automática: no hace falta medirlo a mano.
