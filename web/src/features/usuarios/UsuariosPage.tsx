import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import type { Perfil } from '@caja/shared/tipos';
import { Boton } from '../../components/Boton';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Insignia, Vacio } from '../../components/Estados';
import { Selector } from '../../components/Selector';
import { mensajeDeError } from '../../lib/api';
import { useSesion } from '../auth/useSesion';
import { apiUsuarios, claveUsuarios, type FiltrosUsuarios } from './api';
import { OPCIONES_ROL, UsuarioDialog, type ModoDialogo } from './UsuarioDialog';

const NOMBRE_ROL = Object.fromEntries(OPCIONES_ROL.map((o) => [o.valor, o.texto]));

/** Gestión de usuarios para el superadmin (USR-01, USR-02, USR-06). */
export function UsuariosPage() {
  const { cliente } = useSesion();
  const [filtros, setFiltros] = useState<FiltrosUsuarios>({ rol: '', activo: '' });
  const [dialogo, setDialogo] = useState<ModoDialogo | null>(null);
  const consulta = useQuery({ queryKey: claveUsuarios(filtros), queryFn: () => apiUsuarios.listar(cliente, filtros) });

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Usuarios</h1>
        <Boton onClick={() => setDialogo({ tipo: 'crear' })}>Nuevo usuario</Boton>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:max-w-md">
        <Selector
          etiqueta="Rol"
          opciones={[{ valor: '', texto: 'Todos' }, ...OPCIONES_ROL]}
          value={filtros.rol}
          onChange={(e) => setFiltros({ ...filtros, rol: e.target.value as FiltrosUsuarios['rol'] })}
        />
        <Selector
          etiqueta="Estado"
          opciones={[
            { valor: '', texto: 'Todos' },
            { valor: 'true', texto: 'Activos' },
            { valor: 'false', texto: 'Inactivos' },
          ]}
          value={filtros.activo}
          onChange={(e) => setFiltros({ ...filtros, activo: e.target.value as FiltrosUsuarios['activo'] })}
        />
      </div>

      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : consulta.data.length === 0 ? (
        <Vacio>No hay usuarios con estos filtros.</Vacio>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {consulta.data.map((u) => (
            <FilaUsuario key={u.id} usuario={u} alEditar={() => setDialogo({ tipo: 'editar', usuario: u })} alRestablecer={() => setDialogo({ tipo: 'clave', usuario: u })} />
          ))}
        </ul>
      )}

      {dialogo && <UsuarioDialog modo={dialogo} alCerrar={() => setDialogo(null)} />}
    </section>
  );
}

function FilaUsuario({ usuario, alEditar, alRestablecer }: { usuario: Perfil; alEditar: () => void; alRestablecer: () => void }) {
  const idNombre = useId();
  return (
    <li aria-labelledby={idNombre} className="flex flex-col gap-3 rounded-xl border border-linea bg-superficie p-4">
      <div>
        <p id={idNombre} className="text-lg font-semibold">
          {usuario.nombre}
        </p>
        <p className="text-texto-suave">@{usuario.usuario}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Insignia tono="marca">{NOMBRE_ROL[usuario.rol]}</Insignia>
        {usuario.activo ? <Insignia tono="exito">Activo</Insignia> : <Insignia tono="peligro">Inactivo</Insignia>}
        {usuario.debe_cambiar_clave && <Insignia tono="alerta">Cambio de clave pendiente</Insignia>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Boton variante="secundario" onClick={alEditar}>
          Editar
        </Boton>
        <Boton variante="fantasma" onClick={alRestablecer}>
          Restablecer clave
        </Boton>
      </div>
    </li>
  );
}
