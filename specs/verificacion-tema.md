# Verificación manual: tema claro y oscuro, y nombre Kioski (NFR-14, NFR-02.1)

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

## 3. Selector arriba a la derecha (NFR-14.3, NFR-14.4)
1. Mira la esquina superior derecha. En el celular está en la barra de arriba, junto a **Menú**; en el computador, en la barra superior; también en la pantalla de ingreso.
   **Debes ver:** tres íconos sin texto (monitor, sol y luna), con el **monitor** marcado.
   - En el computador, al pasar el mouse por el monitor dice "Sistema (ahora claro)" u "(ahora oscuro)"; por el sol, "Claro"; por la luna, "Oscuro".
2. Toca la **luna** con el celular en claro.
   **Debes ver:** la app cambia de inmediato a oscuro.
3. Cierra la app y vuelve a abrirla, o recarga en el computador.
   **Debes ver:** sigue en oscuro, también en la pantalla de ingreso si cierras sesión.
4. Cambia el tema del celular.
   **Debes ver:** la app **no** cambia, porque elegiste Oscuro a mano.
5. Toca el **monitor**.
   **Debes ver:** la app retoma el tema del celular y vuelve a seguir sus cambios.
6. En el computador, prueba con el teclado: Tab hasta el selector y luego las flechas.
   **Debes ver:** la selección se mueve y el tema cambia con cada flecha.
7. Abre el **Menú**.
   **Debes ver:** el selector ya no está ahí.

La elección es **por dispositivo**: en otro celular, o en otro navegador del computador, empieza en el monitor (Sistema).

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

## 5. Icono y nombre de la app (NFR-14.9, NFR-02.1)
1. Desinstala la app y vuelve a instalarla ("Agregar a inicio").
   **Debes ver:**
   - el icono nuevo: sombrero, la "K" con el kiosco y la palabra Kioski, en morado sobre azul noche;
   - las esquinas redondeadas por el propio celular, **sin bordes ni picos blancos**;
   - en Android con iconos circulares, la palabra Kioski completa dentro del círculo;
   - el nombre **Kioski** bajo el icono.
2. En el computador, abre la app en el navegador.
   **Debes ver:** el icono nuevo en la pestaña (favicon).
3. Revisa la pantalla de ingreso, la pestaña del navegador y la marca del menú.
   **Debes ver:** dicen **Kioski**; el ingreso muestra el logo grande sobre el título, y el menú, el logo pequeño junto al nombre, en lugar de la "K".
4. Exporta a Excel.
   **Debes ver:** el archivo se llama `kioski_<desde>_<hasta>.xlsx`.

## 6. Legibilidad (NFR-14.8)
Recorre en modo claro Venta, Cobrar, Mi turno, Inventario, Pendientes, Tablero y Auditoría.

**Debes ver:** todo el texto legible, incluido el gris de las ayudas; los campos con su borde visible, y los avisos y las insignias con buen contraste.

El contraste exacto lo verifica la prueba automática: no hace falta medirlo a mano.
