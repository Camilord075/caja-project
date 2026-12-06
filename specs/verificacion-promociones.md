# Verificación manual de promociones (fase 13)

Sigue estos pasos en el celular y en el computador. Cada uno dice qué debes ver. Usa un admin y un cajero, y un turno abierto para el cajero.

## Preparación

1. **Productos de prueba:** como admin, crea dos productos con existencias, por ejemplo:
   - "Pulsera" a **$15.000** con 20 unidades;
   - "Gorra" a **$15.000** con **1** unidad, para probar el tope del 2x1.
2. **Producto nuevo:** en **Productos → Nuevo producto**, mira la pestaña **Promoción**.
   **Debes ver:** la pestaña deshabilitada y el texto "Guarda el producto para agregar una promoción."

## 1. Configurar la escala de las pulseras (PROMO-01, PROMO-02)

1. **Abre la pestaña:** abre "Pulsera" y toca **Promoción**.
   **Debes ver:**
   - "Este producto no tiene promoción.";
   - los botones "Lleva N, paga M" y "Precio por cantidad";
   - en la dirección, `?pestana=promocion`. Al recargar, sigues en esa pestaña.
2. **Elige el tipo:** toca **Precio por cantidad**.
   **Debes ver:** "1 unidad · $15.000 (precio del producto)", que no se puede editar.
3. **Fila cara:** en la fila 1 escribe cantidad **2** y precio **30.000**.
   **Debes ver:** "Debe costar menos de $30.000: máximo $29.999." y **Guardar promoción** deshabilitado.
4. **Primera fila válida:** cambia el precio a **28.000**.
   **Debes ver:** "$14.000 c/u".
5. **Segunda fila:** toca **Agregar fila** y escribe **3** y **38.000**.
   **Debes ver:** en la vista previa, 1 = $15.000, 2 = $28.000, 3 = $38.000, 4 = $53.000 (ahorra $7.000), 5 = $66.000 y 6 = $76.000, cada una con cómo se arma, por ejemplo "3 por $38.000 + 1 × $15.000".
6. **Cantidad repetida:** escribe la misma cantidad en dos filas.
   **Debes ver:** "Esa cantidad ya está en otra fila." Corrígela.
7. **Guarda:** toca **Guardar promoción**.
   **Debes ver:** "Promoción guardada." y vuelves a la lista de productos, con la insignia **Promo** en la pulsera.

## 2. Configurar un 2x1 (PROMO-01.1)

1. **Elige el atajo:** en "Gorra" → **Promoción**, toca **Lleva N, paga M** y luego **2x1**.
   **Debes ver:** Lleva = 2, Paga = 1 y la vista previa con 2 = $15.000 y 3 = $30.000.
2. **Guarda:** toca **Guardar promoción**.
   **Debes ver:** vuelves a la lista, con la insignia **2x1** en la gorra.

## 3. Vender con la escala (PROMO-03, PROMO-04)

1. **Tarjeta:** como cajero, en **Venta**, busca la pulsera.
   **Debes ver:** la etiqueta **"3 por $38.000"** en la tarjeta.
2. **Una unidad:** tócala una vez.
   **Debes ver:** en el carrito $15.000 y la pista "Lleva 2 por $28.000".
3. **Unidad a unidad:** sigue tocando hasta 6.
   **Debes ver:** el total de la línea pasa por $28.000, $38.000, $53.000, $66.000 y $76.000, con la insignia **Promo**, el total normal tachado y cómo se armó.
4. **Cantidad escrita:** escribe **4** en la cantidad.
   **Debes ver:** $53.000, "3 por $38.000 + 1 × $15.000".

## 4. 2x1 y existencias (PROMO-04.2, INV-04)

1. **Tope del 2x1:** toca la gorra, que tiene 1 sola unidad.
   **Debes ver:** se agrega 1 y el aviso "Solo queda 1 unidad de «Gorra»: la promoción no se completa."
2. **Con existencias:** como admin, registra una entrada de 5 gorras. Vacía el carrito y toca la gorra otra vez.
   **Debes ver:** se agregan **2** de una vez y la línea cuesta $15.000.

## 5. Rebaja junto a promoción (PROMO-03.3)

1. **Rebaja:** con 2 pulseras en el carrito ($28.000), agrega 1 pulsera con **Rebaja** a $12.000.
   **Debes ver:** dos líneas: "Pulsera" a $28.000 con Promo, y "Pulsera (rebaja $12.000)" aparte. Total $40.000: la rebaja no cuenta para la promoción.

## 6. Cobro (PROMO-04.6)

1. **Abre el cobro:** con 4 pulseras y 2 gorras, toca **Cobrar**.
   **Debes ver:** total $68.000, el total normal tachado ($90.000) y "Promociones −$22.000".
2. **Confirma:** cobra la venta y ábrela en **Mi turno**.
   **Debes ver:** las dos líneas con **Promo**, el total normal tachado y cómo se armó. Total $68.000.

## 7. La promoción cambió mientras se cobraba (PROMO-03.5)

1. **Prepara el carrito:** como cajero, arma 4 pulseras y abre **Cobrar**, sin confirmar.
2. **Cambia la promoción:** en otra pestaña o equipo, como admin, apaga el interruptor **Promoción activa** de la pulsera y guarda.
3. **Confirma el cobro.**
   **Debes ver:**
   - "La promoción de un producto cambió. Revisa el nuevo total." y "Nuevo total: $60.000";
   - el cobro sigue abierto y el carrito no se pierde. Confirma de nuevo y se registra.
4. **Deja todo como estaba:** vuelve a activar la promoción.

## 8. Cambio de precio que choca con la escala (PROMO-01.3)

1. **Baja el precio:** como admin, en **Datos** de la pulsera, cambia el precio a **$14.000** y guarda.
   **Debes ver:** "La promoción tiene filas que quedarían más caras que el precio nuevo: ajústalas primero." con el botón **Ir a Promoción**, que te lleva a la pestaña. Un precio de $16.000 sí se guarda.

## 9. Quitar y permisos (PROMO-02)

1. **Quitar:** en la gorra, toca **Quitar promoción** y confirma.
   **Debes ver:** "Promoción quitada." y vuelves a la lista; la insignia desaparece de la lista y de la tarjeta de Venta.
2. **Permisos:** como cajero, la pestaña **Productos** no aparece. Las promociones solo se configuran como admin o superadmin.

## 10. Tablero, Excel y auditoría (PROMO-05, PROMO-02.6)

1. **Tablero:** en **Tablero → Hoy**.
   **Debes ver:** el indicador **Promociones** con el valor descontado y las unidades, aparte de **Rebajas**.
2. **Anulación:** anula la venta del paso 6.
   **Debes ver:** el descuento de esa venta sale del indicador y las existencias vuelven.
3. **Excel:** exporta el día.
   **Debes ver:** en la hoja Ítems, las columnas "Total línea", "Promoción" (por ejemplo "3 por $38.000 + 1 × $15.000") y "Descuento promoción".
4. **Auditoría:** en **Auditoría**, filtra por **Promoción cambiada**.
   **Debes ver:** "Promoción de «Pulsera»: sin promoción → 2 por $28.000, 3 por $38.000 (activa)", las activaciones y desactivaciones, y la promoción quitada de la gorra.
