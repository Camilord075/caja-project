import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { esquemaProducto } from '@caja/shared/esquemas';
import type { Producto } from '@caja/shared/tipos';
import { useAvisos } from '../../components/Avisos';
import { Boton } from '../../components/Boton';
import { Campo } from '../../components/Campo';
import { CampoMonto } from '../../components/CampoMonto';
import { Confirmar } from '../../components/Confirmar';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando } from '../../components/Estados';
import { ErrorApi, mensajeDeError } from '../../lib/api';
import { erroresDelServidor, validarFormulario, type ErroresCampos } from '../../lib/formularios';
import { comprimirImagen } from '../../lib/imagenes';
import { useSesion } from '../auth/useSesion';
import { apiProductos, claves, type CambiosProducto } from './api';
import { FotoProducto } from './FotoProducto';
import { PestanaPromocion } from './PestanaPromocion';

/** Crear o editar un producto (PROD-01..04). */
export function ProductoFormPage() {
  const { id } = useParams();
  const { cliente } = useSesion();
  const existente = useQuery({ queryKey: claves.uno(id ?? ''), queryFn: () => apiProductos.obtener(cliente, id!), enabled: Boolean(id) });

  if (id && existente.isPending) return <Cargando />;
  if (id && existente.isError) return <ErrorCarga mensaje={mensajeDeError(existente.error)} alReintentar={() => void existente.refetch()} />;
  return <Editor key={id ?? 'nuevo'} producto={id ? existente.data! : null} />;
}

type Pestana = 'datos' | 'promocion';

/** Pestañas Datos y Promoción (PROMO-02.1); la activa va en la URL (?pestana=promocion). */
function Editor({ producto }: { producto: Producto | null }) {
  const [params, setParams] = useSearchParams();
  const pestana: Pestana = producto && params.get('pestana') === 'promocion' ? 'promocion' : 'datos';
  const base = useId();
  const refs = { datos: useRef<HTMLButtonElement>(null), promocion: useRef<HTMLButtonElement>(null) };
  const ir = (p: Pestana) => setParams(p === 'promocion' ? { pestana: 'promocion' } : {}, { replace: true });
  const id = (p: Pestana, parte: 'tab' | 'panel') => `${base}-${parte}-${p}`;

  function teclado(e: KeyboardEvent) {
    if (!producto || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const destino: Pestana = e.key === 'Home' ? 'datos' : e.key === 'End' ? 'promocion' : pestana === 'datos' ? 'promocion' : 'datos';
    ir(destino);
    refs[destino].current?.focus();
  }

  const pestanaBoton = (p: Pestana, texto: string, deshabilitada = false) => (
    <button
      ref={refs[p]}
      type="button"
      role="tab"
      id={id(p, 'tab')}
      aria-selected={pestana === p}
      aria-controls={pestana === p ? id(p, 'panel') : undefined}
      tabIndex={pestana === p ? 0 : -1}
      disabled={deshabilitada}
      onClick={() => ir(p)}
      className={`min-h-11 border-b-2 px-4 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
        pestana === p ? 'border-marca-oscura text-texto' : 'border-transparent text-texto-suave hover:text-texto'
      }`}
    >
      {texto}
    </button>
  );

  return (
    <section className="mx-auto flex max-w-lg flex-col gap-4">
      <h1 className="text-2xl font-semibold">{producto ? 'Editar producto' : 'Nuevo producto'}</h1>
      <div>
        <div role="tablist" aria-label="Secciones del producto" onKeyDown={teclado} className="flex gap-1 border-b border-linea">
          {pestanaBoton('datos', 'Datos')}
          {pestanaBoton('promocion', 'Promoción', !producto)}
        </div>
        {!producto && <p className="mt-2 text-sm text-texto-tenue">Guarda el producto para agregar una promoción.</p>}
      </div>
      <div role="tabpanel" id={id(pestana, 'panel')} aria-labelledby={id(pestana, 'tab')} className="flex flex-col gap-4">
        {pestana === 'promocion' && producto ? <PestanaPromocion producto={producto} /> : <Formulario producto={producto} alIrAPromocion={() => ir('promocion')} />}
      </div>
    </section>
  );
}

interface Datos {
  nombre: string;
  categoria: string;
  precio: number | null;
  activo: boolean;
  /** Solo al crear (INV-01.2). */
  existencias_iniciales: number | null;
}

function Formulario({ producto, alIrAPromocion }: { producto: Producto | null; alIrAPromocion: () => void }) {
  const { cliente } = useSesion();
  const qc = useQueryClient();
  const navegar = useNavigate();
  const { mostrar } = useAvisos();
  const idLista = useId();
  const idFoto = useId();

  const catalogo = useQuery({ queryKey: claves.admin, queryFn: () => apiProductos.listar(cliente, true) });
  const categorias = useQuery({ queryKey: claves.categorias, queryFn: () => apiProductos.categorias(cliente) });

  const [datos, setDatos] = useState<Datos>({
    nombre: producto?.nombre ?? '',
    categoria: producto?.categoria ?? '',
    precio: producto?.precio ?? null,
    activo: producto?.activo ?? true,
    existencias_iniciales: null,
  });
  const [foto, setFoto] = useState<Blob | null>(null);
  const [vistaPrevia, setVistaPrevia] = useState<string | null>(null);
  const [quitarFoto, setQuitarFoto] = useState(false);
  const [errorFoto, setErrorFoto] = useState<string | null>(null);
  const [errores, setErrores] = useState<ErroresCampos>({});
  const [general, setGeneral] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [repetido, setRepetido] = useState<string | null>(null);
  // PROMO-01.3: el precio nuevo deja la escala más cara que las unidades sueltas.
  const [choquePromocion, setChoquePromocion] = useState(false);

  useEffect(() => () => {
    if (vistaPrevia) URL.revokeObjectURL(vistaPrevia);
  }, [vistaPrevia]);

  async function elegirFoto(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0];
    if (!archivo) return;
    setErrorFoto(null);
    try {
      const { blob } = await comprimirImagen(archivo);
      setFoto(blob);
      setQuitarFoto(false);
      setVistaPrevia(typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : null);
    } catch (err) {
      setFoto(null);
      setErrorFoto(mensajeDeError(err));
    }
  }

  // Las existencias iniciales solo se envían al crear y si son mayores que 0.
  function valoresFormulario() {
    const { existencias_iniciales, ...resto } = datos;
    return { ...resto, precio: datos.precio ?? 0, ...(!producto && existencias_iniciales ? { existencias_iniciales } : {}) };
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    setGeneral(null);
    setChoquePromocion(false);
    const r = validarFormulario(esquemaProducto, valoresFormulario());
    if ('errores' in r) return setErrores(r.errores);
    setErrores({});
    // PROD-01.6: advertir nombre repetido entre los activos
    const nombre = r.datos.nombre.toLowerCase();
    const igual = catalogo.data?.find((p) => p.activo && p.id !== producto?.id && p.nombre.trim().toLowerCase() === nombre);
    if (igual) return setRepetido(igual.nombre);
    void guardar();
  }

  async function guardar() {
    setRepetido(null);
    setGuardando(true);
    const valores = esquemaProducto.parse(valoresFormulario());
    let guardado: Producto;
    try {
      if (producto) {
        const cambios: CambiosProducto = {};
        if (valores.nombre !== producto.nombre) cambios.nombre = valores.nombre;
        if (valores.categoria !== producto.categoria) cambios.categoria = valores.categoria;
        if (valores.precio !== producto.precio) cambios.precio = valores.precio;
        if (valores.activo !== producto.activo) cambios.activo = valores.activo;
        guardado = Object.keys(cambios).length ? await apiProductos.actualizar(cliente, producto.id, cambios) : producto;
      } else {
        guardado = await apiProductos.crear(cliente, { ...valores, id: crypto.randomUUID() });
      }
    } catch (err) {
      if (err instanceof ErrorApi && err.codigo === 'PROMOCION_INVALIDA') {
        setChoquePromocion(true);
        setGuardando(false);
        return;
      }
      const [campos, mensaje] = erroresDelServidor(err);
      setErrores(campos);
      setGeneral(mensaje);
      setGuardando(false);
      return;
    }

    try {
      if (foto) await apiProductos.subirFoto(cliente, guardado.id, foto);
      else if (quitarFoto) await apiProductos.quitarFoto(cliente, guardado.id);
    } catch {
      void qc.invalidateQueries({ queryKey: claves.todos });
      mostrar('error', 'El producto quedó guardado, pero la foto no se pudo subir. Intenta de nuevo.');
      setGuardando(false);
      navegar(`/admin/productos/${guardado.id}`, { replace: true });
      return;
    }

    void qc.invalidateQueries({ queryKey: claves.todos });
    mostrar('exito', producto ? 'Producto actualizado.' : `«${guardado.nombre}» creado.`);
    navegar('/admin/productos');
  }

  const urlActual = quitarFoto ? null : (vistaPrevia ?? producto?.foto_url ?? null);

  return (
    <>
      {choquePromocion && (
        <div role="alert" className="flex flex-col gap-2 rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          <p>La promoción tiene filas que quedarían más caras que el precio nuevo: ajústalas primero.</p>
          <Boton variante="secundario" className="self-start" onClick={alIrAPromocion}>
            Ir a Promoción
          </Boton>
        </div>
      )}
      {general && (
        <p role="alert" className="rounded-md border border-peligro/40 bg-peligro-suave px-4 py-3 font-medium text-peligro">
          {general}
        </p>
      )}
      <form onSubmit={enviar} noValidate className="flex flex-col gap-4 rounded-xl border border-linea bg-superficie p-4">
        <Campo etiqueta="Nombre" value={datos.nombre} onChange={(e) => setDatos({ ...datos, nombre: e.target.value })} error={errores.nombre} />
        <Campo
          etiqueta="Categoría"
          list={idLista}
          value={datos.categoria}
          onChange={(e) => setDatos({ ...datos, categoria: e.target.value })}
          error={errores.categoria}
          ayuda="Escoge una existente para no duplicar categorías."
        />
        <datalist id={idLista}>
          {(categorias.data ?? []).map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <CampoMonto etiqueta="Precio" valor={datos.precio} alCambiar={(precio) => setDatos({ ...datos, precio })} error={errores.precio} />
        {producto ? (
          <p data-testid="existencias-producto" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-texto-suave">
            <span>
              Existencias: <span className="cifra font-semibold text-texto">{producto.existencias}</span>
            </span>
            <Link to="/inventario" className="inline-flex min-h-11 items-center font-medium text-marca-oscura underline-offset-4 hover:underline">
              Gestionar en Inventario
            </Link>
          </p>
        ) : (
          <CampoMonto
            etiqueta="Existencias iniciales"
            valor={datos.existencias_iniciales}
            alCambiar={(existencias_iniciales) => setDatos({ ...datos, existencias_iniciales })}
            error={errores.existencias_iniciales}
            ayuda="Opcional. Después se cargan con Entrada en Inventario."
          />
        )}
        <label className="flex min-h-11 items-center gap-3 font-medium">
          <input type="checkbox" className="size-5 accent-marca-oscura" checked={datos.activo} onChange={(e) => setDatos({ ...datos, activo: e.target.checked })} />
          Disponible para la venta
        </label>

        <div className="flex flex-col gap-2">
          <label htmlFor={idFoto} className="font-medium">
            Foto
          </label>
          <div className="flex items-center gap-3">
            <FotoProducto nombre={datos.nombre || '?'} url={urlActual} className="size-20" />
            <input
              id={idFoto}
              type="file"
              accept="image/*"
              onChange={(e) => void elegirFoto(e)}
              aria-describedby={errorFoto ? `${idFoto}-error` : undefined}
              className="min-h-11 text-sm file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-marca-suave file:px-3 file:font-semibold file:text-marca-oscura"
            />
          </div>
          {foto && <p className="text-sm text-exito">Foto lista para subir.</p>}
          {errorFoto && (
            <p id={`${idFoto}-error`} className="text-sm font-medium text-peligro">
              {errorFoto}
            </p>
          )}
          {producto?.foto_url && !quitarFoto && !foto && (
            <Boton variante="fantasma" className="self-start" onClick={() => setQuitarFoto(true)}>
              Quitar foto
            </Boton>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Link to="/admin/productos" className="inline-flex min-h-11 items-center rounded-md border border-linea bg-superficie-2 px-4 font-medium transition-colors hover:bg-superficie-3">
            Cancelar
          </Link>
          <Boton type="submit" cargando={guardando}>
            Guardar producto
          </Boton>
        </div>
      </form>

      <Confirmar
        abierto={repetido !== null}
        titulo="Nombre repetido"
        textoConfirmar="Guardar de todos modos"
        alCancelar={() => setRepetido(null)}
        alConfirmar={() => void guardar()}
      >
        Ya existe un producto activo llamado «{repetido}». ¿Quieres guardarlo de todos modos?
      </Confirmar>
    </>
  );
}
