import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { esquemaActualizarUsuario, esquemaCrearUsuario, esquemaRestablecerClave } from '@caja/shared/esquemas';
import type { Perfil, Rol } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { Modal } from '../../components/Modal';
import { Selector } from '../../components/Selector';
import { erroresDelServidor, validarFormulario, type ErroresCampos } from '../../lib/formularios';
import { useSesion } from '../auth/useSesion';
import { apiUsuarios, claveUsuarios } from './api';

export type ModoDialogo = { tipo: 'crear' } | { tipo: 'editar'; usuario: Perfil } | { tipo: 'clave'; usuario: Perfil };

export const OPCIONES_ROL: { valor: Rol; texto: string }[] = [
  { valor: 'cajero', texto: 'Cajero' },
  { valor: 'admin', texto: 'Admin' },
  { valor: 'superadmin', texto: 'Superadmin' },
];

function MensajeError({ texto }: { texto: string | null }) {
  if (!texto) return null;
  return (
    <p role="alert" className="mb-4 rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
      {texto}
    </p>
  );
}

/** Hook común: mutación + errores por campo y generales. */
function useEnvio<T>(accion: () => Promise<T>, alExito: (r: T) => void) {
  const qc = useQueryClient();
  const [errores, setErrores] = useState<ErroresCampos>({});
  const [general, setGeneral] = useState<string | null>(null);
  const mutacion = useMutation({
    mutationFn: accion,
    onSuccess: (r) => {
      void qc.invalidateQueries({ queryKey: claveUsuarios() });
      alExito(r);
    },
    onError: (e) => {
      const [campos, mensaje] = erroresDelServidor(e);
      setErrores(campos);
      setGeneral(mensaje);
    },
  });
  return { errores, setErrores, general, setGeneral, mutacion };
}

export function UsuarioDialog({ modo, alCerrar }: { modo: ModoDialogo; alCerrar: () => void }) {
  if (modo.tipo === 'crear') return <DialogoCrear alCerrar={alCerrar} />;
  if (modo.tipo === 'editar') return <DialogoEditar usuario={modo.usuario} alCerrar={alCerrar} />;
  return <DialogoClave usuario={modo.usuario} alCerrar={alCerrar} />;
}

// USR-01
function DialogoCrear({ alCerrar }: { alCerrar: () => void }) {
  const { cliente } = useSesion();
  const { mostrar } = useAvisos();
  const [datos, setDatos] = useState({ usuario: '', nombre: '', rol: 'cajero' as Rol, clave: '' });
  const envio = useEnvio(
    () => apiUsuarios.crear(cliente, esquemaCrearUsuario.parse(datos)),
    (p) => {
      mostrar('exito', `Usuario ${p.usuario} creado. Debe cambiar la clave al entrar.`);
      alCerrar();
    },
  );

  function enviar(e: FormEvent) {
    e.preventDefault();
    envio.setGeneral(null);
    const r = validarFormulario(esquemaCrearUsuario, datos);
    if ('errores' in r) return envio.setErrores(r.errores);
    envio.setErrores({});
    envio.mutacion.mutate();
  }

  return (
    <Modal
      abierto
      titulo="Nuevo usuario"
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-crear-usuario" cargando={envio.mutacion.isPending}>
            Crear usuario
          </Boton>
        </>
      }
    >
      <MensajeError texto={envio.general} />
      <form id="form-crear-usuario" onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <Campo
          etiqueta="Usuario"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={datos.usuario}
          onChange={(e) => setDatos({ ...datos, usuario: e.target.value })}
          error={envio.errores.usuario}
          ayuda="Minúsculas, sin espacios. Con él inicia sesión."
        />
        <Campo etiqueta="Nombre" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} error={envio.errores.nombre} />
        <Selector etiqueta="Rol" opciones={OPCIONES_ROL} value={datos.rol} onChange={(e) => setDatos({ ...datos, rol: e.target.value as Rol })} />
        <Campo
          etiqueta="Contraseña temporal"
          autoComplete="off"
          value={datos.clave}
          onChange={(e) => setDatos({ ...datos, clave: e.target.value })}
          error={envio.errores.clave}
          ayuda="Mínimo 8 caracteres. Comunícala al usuario: deberá cambiarla al entrar."
        />
      </form>
    </Modal>
  );
}

// USR-02
function DialogoEditar({ usuario, alCerrar }: { usuario: Perfil; alCerrar: () => void }) {
  const { cliente } = useSesion();
  const { mostrar } = useAvisos();
  const [datos, setDatos] = useState({ nombre: usuario.nombre, rol: usuario.rol, activo: usuario.activo });
  const cambios = {
    ...(datos.nombre.trim() !== usuario.nombre ? { nombre: datos.nombre } : {}),
    ...(datos.rol !== usuario.rol ? { rol: datos.rol } : {}),
    ...(datos.activo !== usuario.activo ? { activo: datos.activo } : {}),
  };
  const envio = useEnvio(
    () => apiUsuarios.actualizar(cliente, usuario.id, esquemaActualizarUsuario.parse(cambios)),
    () => {
      mostrar('exito', 'Cambios guardados.');
      alCerrar();
    },
  );

  function enviar(e: FormEvent) {
    e.preventDefault();
    envio.setGeneral(null);
    if (Object.keys(cambios).length === 0) return alCerrar();
    const r = validarFormulario(esquemaActualizarUsuario, cambios);
    if ('errores' in r) return envio.setErrores(r.errores);
    envio.setErrores({});
    envio.mutacion.mutate();
  }

  return (
    <Modal
      abierto
      titulo={`Editar a ${usuario.nombre}`}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-editar-usuario" cargando={envio.mutacion.isPending}>
            Guardar cambios
          </Boton>
        </>
      }
    >
      <MensajeError texto={envio.general} />
      <form id="form-editar-usuario" onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <p className="text-texto-suave">
          Usuario: <strong>@{usuario.usuario}</strong> (no se puede cambiar)
        </p>
        <Campo etiqueta="Nombre" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} error={envio.errores.nombre} />
        <Selector etiqueta="Rol" opciones={OPCIONES_ROL} value={datos.rol} onChange={(e) => setDatos({ ...datos, rol: e.target.value as Rol })} />
        <label className="flex min-h-11 items-center gap-3 font-medium">
          <input type="checkbox" className="size-5 accent-marca-oscura" checked={datos.activo} onChange={(e) => setDatos({ ...datos, activo: e.target.checked })} />
          Usuario activo
        </label>
        {!datos.activo && usuario.activo && (
          <p className="text-sm text-alerta">Al desactivarlo no podrá iniciar sesión y su sesión abierta se cerrará.</p>
        )}
      </form>
    </Modal>
  );
}

// USR-02.3
function DialogoClave({ usuario, alCerrar }: { usuario: Perfil; alCerrar: () => void }) {
  const { cliente } = useSesion();
  const { mostrar } = useAvisos();
  const [clave, setClave] = useState('');
  const envio = useEnvio(
    () => apiUsuarios.restablecerClave(cliente, usuario.id, clave),
    () => {
      mostrar('exito', `Clave de ${usuario.usuario} restablecida.`);
      alCerrar();
    },
  );

  function enviar(e: FormEvent) {
    e.preventDefault();
    envio.setGeneral(null);
    const r = validarFormulario(esquemaRestablecerClave, { clave });
    if ('errores' in r) return envio.setErrores(r.errores);
    envio.setErrores({});
    envio.mutacion.mutate();
  }

  return (
    <Modal
      abierto
      titulo={`Restablecer la clave de ${usuario.nombre}`}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton variante="secundario" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton type="submit" form="form-clave-usuario" variante="peligro" cargando={envio.mutacion.isPending}>
            Restablecer
          </Boton>
        </>
      }
    >
      <MensajeError texto={envio.general} />
      <form id="form-clave-usuario" onSubmit={enviar} noValidate className="flex flex-col gap-4">
        <p>Su contraseña actual dejará de funcionar. Con la temporal podrá entrar y deberá cambiarla al entrar.</p>
        <Campo etiqueta="Contraseña temporal" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} error={envio.errores.clave} />
      </form>
    </Modal>
  );
}
