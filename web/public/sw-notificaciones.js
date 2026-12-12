/* global self */
/* Notificaciones push de Kioski (NOTIF-03, NOTIF-04, design.md §19.6).
 * Workbox lo carga con importScripts dentro del service worker generado por vite-plugin-pwa.
 * JavaScript plano, sin build: solo usa `self`. */
(function (sw) {
  var PENDIENTES = '/admin/pendientes';

  /** Solo rutas propias ("/..."), nunca otro origen (evita abrir enlaces ajenos). */
  function rutaSegura(url) {
    return typeof url === 'string' && url.charAt(0) === '/' && url.charAt(1) !== '/' && url.charAt(1) !== '\\' ? url : PENDIENTES;
  }

  function ventanas() {
    return sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  }

  function avisarVentanas(mensaje) {
    return ventanas().then(function (lista) {
      lista.forEach(function (v) {
        v.postMessage(mensaje);
      });
    });
  }

  sw.addEventListener('push', function (evento) {
    var datos;
    try {
      datos = evento.data ? evento.data.json() : null;
    } catch {
      datos = null;
    }
    var valido = datos && typeof datos.titulo === 'string' && typeof datos.cuerpo === 'string';
    var titulo = valido ? datos.titulo : 'Kioski';
    var opciones = {
      body: valido ? datos.cuerpo : 'Tienes una solicitud pendiente',
      tag: valido && typeof datos.tag === 'string' ? datos.tag : 'kioski-pendientes',
      renotify: true,
      icon: '/pwa-192x192.png',
      badge: '/pwa-64x64.png',
      lang: 'es-CO',
      data: { url: rutaSegura(valido ? datos.url : PENDIENTES) },
    };
    evento.waitUntil(Promise.all([sw.registration.showNotification(titulo, opciones), avisarVentanas({ tipo: 'notificacion' })]));
  });

  sw.addEventListener('notificationclick', function (evento) {
    evento.notification.close();
    var url = rutaSegura(evento.notification.data && evento.notification.data.url);
    evento.waitUntil(
      ventanas().then(function (lista) {
        var propia = lista.find(function (v) {
          return v.url.indexOf(sw.location.origin + '/') === 0;
        });
        if (propia) {
          // NOTIF-04.2: la ventana abierta navega dentro de la app, sin recargar.
          return propia.focus().then(function () {
            propia.postMessage({ tipo: 'abrir', url: url });
          });
        }
        return sw.clients.openWindow(sw.location.origin + url);
      }),
    );
  });

  // El navegador renovó la suscripción: se vuelve a suscribir con la misma llave y la app,
  // que tiene la sesión, la registra en el servidor (sincronizarPush) al recibir el aviso o al abrirse.
  sw.addEventListener('pushsubscriptionchange', function (evento) {
    var anterior = evento.oldSubscription;
    var llave = anterior && anterior.options ? anterior.options.applicationServerKey : null;
    var renovar = evento.newSubscription
      ? Promise.resolve(evento.newSubscription)
      : llave
        ? sw.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: llave })
        : Promise.resolve(null);
    evento.waitUntil(
      renovar
        .catch(function () {
          return null;
        })
        .then(function () {
          return avisarVentanas({ tipo: 'suscripcion' });
        }),
    );
  });
})(self);
