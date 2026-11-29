import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import type { Perfil } from '@caja/shared/tipos';
import { llamadas, montarConSesion, esperarTitulo } from '../../pruebas/montar';
import { error, json, perfilDePrueba, type RutasFalsas } from '../../pruebas/servidorFalso';
import { UsuariosPage } from './UsuariosPage';

const superadmin = perfilDePrueba({ id: 's1', usuario: 'super', nombre: 'Super Admin', rol: 'superadmin' });
const lista: Perfil[] = [
  superadmin,
  perfilDePrueba({ id: 'c1', usuario: 'maria', nombre: 'María Pérez', rol: 'cajero' }),
  perfilDePrueba({ id: 'c2', usuario: 'luis', nombre: 'Luis Gómez', rol: 'cajero', activo: false, debe_cambiar_clave: true }),
];

function montar(rutas: RutasFalsas = {}) {
  return montarConSesion(<UsuariosPage />, {
    perfil: superadmin,
    rutas: { 'GET /usuarios': () => json(lista), ...rutas },
  });
}

describe('UsuariosPage (USR-06)', () => {
  it('lista los usuarios con su rol, estado y si deben cambiar la clave', async () => {
    montar();
    await esperarTitulo('Usuarios');
    const maria = await screen.findByRole('listitem', { name: /María Pérez/ });
    expect(within(maria).getByText('@maria')).toBeInTheDocument();
    expect(within(maria).getByText('Cajero')).toBeInTheDocument();
    expect(within(maria).getByText('Activo')).toBeInTheDocument();
    const luis = screen.getByRole('listitem', { name: /Luis Gómez/ });
    expect(within(luis).getByText('Inactivo')).toBeInTheDocument();
    expect(within(luis).getByText('Cambio de clave pendiente')).toBeInTheDocument();
  });

  it('filtra por rol y estado pidiéndolo a la API', async () => {
    const { fetch } = montar();
    await screen.findByRole('listitem', { name: /María Pérez/ });
    await userEvent.selectOptions(screen.getByLabelText('Rol'), 'admin');
    await userEvent.selectOptions(screen.getByLabelText('Estado'), 'false');
    await waitFor(() => {
      const ultima = llamadas(fetch, 'GET /usuarios').at(-1)!;
      expect(ultima.url.searchParams.get('rol')).toBe('admin');
      expect(ultima.url.searchParams.get('activo')).toBe('false');
    });
  });
});

describe('crear usuario (USR-01)', () => {
  it('valida con las reglas compartidas antes de enviar', async () => {
    const { fetch } = montar();
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo usuario' });
    await userEvent.type(within(dialogo).getByLabelText('Usuario'), 'ma ria');
    await userEvent.type(within(dialogo).getByLabelText('Contraseña temporal'), 'corta');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));
    expect(within(dialogo).getByText(/El usuario debe tener de 3 a 30/)).toBeInTheDocument();
    expect(within(dialogo).getByText('La contraseña debe tener al menos 8 caracteres.')).toBeInTheDocument();
    expect(within(dialogo).getByText('Escribe un nombre de 1 a 80 caracteres.')).toBeInTheDocument();
    expect(llamadas(fetch, 'POST /usuarios')).toHaveLength(0);
  });

  it('crea el usuario y recarga la lista', async () => {
    const { fetch } = montar({
      'POST /usuarios': (cuerpo) => json({ ...perfilDePrueba({ id: 'n1' }), ...(cuerpo as object), debe_cambiar_clave: true }, 201),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo usuario' });
    await userEvent.type(within(dialogo).getByLabelText('Usuario'), 'Ana');
    await userEvent.type(within(dialogo).getByLabelText('Nombre'), 'Ana Ruiz');
    await userEvent.selectOptions(within(dialogo).getByLabelText('Rol'), 'admin');
    await userEvent.type(within(dialogo).getByLabelText('Contraseña temporal'), 'temporal1');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /usuarios')[0]!.cuerpo).toEqual({ usuario: 'ana', nombre: 'Ana Ruiz', rol: 'admin', clave: 'temporal1' });
    expect(await screen.findByText('Usuario ana creado. Debe cambiar la clave al entrar.')).toBeInTheDocument();
    expect(llamadas(fetch, 'GET /usuarios').length).toBeGreaterThanOrEqual(2);
  });

  it('muestra el error del servidor (usuario repetido)', async () => {
    montar({ 'POST /usuarios': () => error('USUARIO_EXISTE', 'Ese usuario ya existe.', 409) });
    await userEvent.click(await screen.findByRole('button', { name: 'Nuevo usuario' }));
    const dialogo = screen.getByRole('dialog', { name: 'Nuevo usuario' });
    await userEvent.type(within(dialogo).getByLabelText('Usuario'), 'maria');
    await userEvent.type(within(dialogo).getByLabelText('Nombre'), 'María');
    await userEvent.type(within(dialogo).getByLabelText('Contraseña temporal'), 'temporal1');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Crear usuario' }));
    expect(await within(dialogo).findByText('Ese usuario ya existe.')).toBeInTheDocument();
  });
});

describe('editar usuario (USR-02)', () => {
  it('desactiva a un usuario', async () => {
    const { fetch } = montar({ 'PATCH /usuarios/c1': (cuerpo) => json({ ...lista[1], ...(cuerpo as object) }) });
    const maria = await screen.findByRole('listitem', { name: /María Pérez/ });
    await userEvent.click(within(maria).getByRole('button', { name: 'Editar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar a María Pérez' });
    await userEvent.click(within(dialogo).getByLabelText('Usuario activo'));
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'PATCH /usuarios/c1')[0]!.cuerpo).toEqual({ activo: false });
  });

  it.each([
    ['ULTIMO_SUPERADMIN', 'Debe quedar al menos un superadmin activo.'],
    ['TURNO_ABIERTO', 'Este usuario tiene un turno abierto. Debe cerrarlo antes de desactivarlo.'],
  ])('muestra %s en el diálogo', async (codigo, mensaje) => {
    montar({ 'PATCH /usuarios/c1': () => error(codigo, mensaje, 409) });
    const maria = await screen.findByRole('listitem', { name: /María Pérez/ });
    await userEvent.click(within(maria).getByRole('button', { name: 'Editar' }));
    const dialogo = screen.getByRole('dialog', { name: 'Editar a María Pérez' });
    await userEvent.click(within(dialogo).getByLabelText('Usuario activo'));
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Guardar cambios' }));
    expect(await within(dialogo).findByText(mensaje)).toBeInTheDocument();
  });

  it('restablecer la clave pide una clave temporal y confirma la acción', async () => {
    const { fetch } = montar({ 'POST /usuarios/c1/restablecer-clave': () => json({ ...lista[1], debe_cambiar_clave: true }) });
    const maria = await screen.findByRole('listitem', { name: /María Pérez/ });
    await userEvent.click(within(maria).getByRole('button', { name: 'Restablecer clave' }));
    const dialogo = screen.getByRole('dialog', { name: 'Restablecer la clave de María Pérez' });
    expect(dialogo).toHaveTextContent('deberá cambiarla al entrar');
    await userEvent.type(within(dialogo).getByLabelText('Contraseña temporal'), 'temporal9');
    await userEvent.click(within(dialogo).getByRole('button', { name: 'Restablecer' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(llamadas(fetch, 'POST /usuarios/c1/restablecer-clave')[0]!.cuerpo).toEqual({ clave: 'temporal9' });
  });
});
