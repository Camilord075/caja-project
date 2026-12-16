# Verificación manual: cobrar por encima del precio establecido (fase 15)

Sigue estos pasos en producción (https://caja-project.pages.dev). Cada uno dice qué debes ver. Necesitas:
- tu cuenta de **superadmin**;
- un **cajero** con turno abierto, en otro dispositivo o en una ventana privada;
- un producto de prueba, por ejemplo uno de **$ 18.000**.

El ajuste empieza **apagado**: hasta que lo prendas, la venta funciona igual que antes.

## 1. Solo el superadmin ve el ajuste (VENTA-09.2)

1. **Como superadmin,** abre el menú.
   **Debes ver:** la opción **Ajustes**, debajo de Usuarios.
2. **Como admin o cajero,** abre el menú.
   **Debes ver:** no aparece **Ajustes**. Si escribes `/superadmin/ajustes` en la dirección, la app te lleva a tu inicio.

## 2. Prender el ajuste (VENTA-09.1, VENTA-09.3)

1. **Como superadmin,** entra a **Ajustes**.
   **Debes ver:** el interruptor "Permitir cobrar por encima del precio establecido", **apagado**, con la explicación debajo.
2. **Tócalo.**
   **Debes ver:** el interruptor prendido y el aviso "Ajuste guardado."
3. **Auditoría:** entra a **Auditoría** y filtra por la acción **Cambio de ajustes**.
   **Debes ver:** "Cobrar por encima del precio establecido: apagado → prendido", con tu nombre.

## 3. Cobrar por encima del precio (VENTA-09.4..7)

1. **Como cajero,** entra a **Venta** (si ya la tenías abierta, recarga o espera hasta un minuto).
   **Debes ver:** en cada tarjeta, el botón **Precio** en lugar de "Rebaja".
2. **Toca Precio** en el producto de $ 18.000.
   **Debes ver:** la ventana **Cambiar precio**, con el campo "Precio a cobrar" y la ayuda "Entre $ 10.800 y $ 36.000 · rebaja máxima 40 % · aumento máximo 100 %".
3. **Tope del doble:** escribe **36001**.
   **Debes ver:** "Fuera del rango permitido." y el botón **Agregar** deshabilitado.
4. **Escribe 20000.**
   **Debes ver:** "Aumento de $ 2.000 (11,1 %)". Toca **Agregar**.
5. **Carrito:**
   **Debes ver:** la línea "{producto} (precio $ 20.000)" con la insignia **Aumento** y $ 18.000 tachado al lado de $ 20.000.
6. **Rebajar sigue funcionando:** toca **Precio** otra vez y escribe **15000**.
   **Debes ver:** "Rebaja de $ 3.000 (16,7 %)" y, al agregarla, una línea aparte con la insignia **Rebaja**.
7. **Cobro:** toca **Cobrar**.
   **Debes ver:** el total, "Rebajas −$ 3.000" y "Aumentos +$ 2.000". Confirma el cobro.
8. **Detalle:** en **Mi turno**, abre esa venta.
   **Debes ver:** la línea de $ 20.000 con la insignia **Aumento** y la de $ 15.000 con **Rebaja**, cada una con el precio establecido tachado.

## 4. Reportes (REP-02.7, REP-04.5, VENTA-09.9)

1. **Tablero:** como superadmin, abre **Tablero** en el día de hoy.
   **Debes ver:** el indicador **Aumentos** con $ 2.000 y "1 unidad", aparte de **Rebajas**.
2. **Auditoría:** filtra por **Venta con aumento**.
   **Debes ver:** "Venta #N con aumento · {producto} ×1 a $ 20.000 (antes $ 18.000, +11,1 %)". Con **Venta con rebaja** aparece la línea rebajada de esa misma venta.
3. **Excel:** en **Exportar**, descarga el día de hoy y abre la hoja **Ítems**.
   **Debes ver:** las columnas **Rebaja** y **Aumento**; la línea de $ 20.000 tiene Aumento 2.000 y Rebaja 0.

## 5. Apagarlo con un carrito abierto (VENTA-09.8)

1. **Como cajero,** agrega otra vez el producto a $ 20.000 y **no cobres**.
2. **Como superadmin,** apaga el interruptor en **Ajustes**.
   **Debes ver:** "Ajuste guardado." y el interruptor apagado.
3. **Como cajero,** espera hasta un minuto o cambia de pestaña y vuelve.
   **Debes ver:** la línea marcada en rojo con "Ya no se permite cobrar por encima del precio establecido. Quítala.", el botón **Cobrar** deshabilitado y el botón de las tarjetas otra vez **Rebaja**.
   Si alcanzas a tocar **Confirmar cobro** antes de que se refresque, el servidor lo rechaza con "El precio a cobrar está fuera del rango permitido." y la línea queda marcada.
4. **Quita la línea.**
   **Debes ver:** **Cobrar** se habilita otra vez.
5. **Ventas anteriores:** la venta del paso 3 sigue igual, con su insignia **Aumento**.

Al terminar, deja el ajuste como quieras usarlo: prendido o apagado.
