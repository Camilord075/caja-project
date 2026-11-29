import type { Perfil } from '@caja/shared/tipos';
import type { ClienteDb } from '../env';
import { ErrorApi, desdePostgrest } from './errores';

export const COLUMNAS_PERFIL = 'id, usuario, nombre, rol, activo, debe_cambiar_clave, creado_en';

/** Lee un perfil; con clienteUsuario aplica RLS (el dueño o un admin). */
export async function leerPerfil(db: ClienteDb, id: string): Promise<Perfil> {
  const { data, error } = await db.from('perfiles').select(COLUMNAS_PERFIL).eq('id', id).maybeSingle();
  if (error) throw desdePostgrest(error);
  if (!data) throw new ErrorApi('NO_AUTENTICADO');
  return data;
}
