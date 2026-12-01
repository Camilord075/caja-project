// Aplica el tema antes de pintar la primera pantalla (NFR-14.5, design.md §17.3).
// Es un archivo propio porque la CSP no permite scripts en línea. Repite la lógica de src/lib/tema.ts;
// src/lib/tema.test.tsx comprueba que den el mismo resultado. Si algo falla, queda el oscuro de @theme.
/* global window, document */
(function () {
  try {
    var preferencia = 'sistema';
    try {
      var guardada = window.localStorage.getItem('caja:tema');
      if (guardada === 'claro' || guardada === 'oscuro' || guardada === 'sistema') preferencia = guardada;
    } catch {
      // Sin almacenamiento (modo privado): se sigue al sistema.
    }
    var oscuro = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)').matches : true;
    var tema = preferencia === 'sistema' ? (oscuro ? 'oscuro' : 'claro') : preferencia;
    document.documentElement.setAttribute('data-tema', tema);
    var barra = document.querySelector('meta[name="theme-color"]');
    if (barra) barra.setAttribute('content', tema === 'claro' ? '#f6f5fa' : '#0b0c0e');
  } catch {
    // Nunca bloquea la carga de la app.
  }
})();
