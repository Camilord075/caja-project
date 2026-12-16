import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import { ErrorCarga } from '../../components/ErrorCarga';
import { Cargando, Vacio } from '../../components/Estados';
import { RangoFechas } from '../../components/RangoFechas';
import { mensajeDeError } from '../../lib/api';
import { atajosRango, type Rango } from '../../lib/fechas';
import { useSesion } from '../auth/useSesion';

interface Tablero {
  ventas: { num: number; total: number; ticket_promedio: number; anuladas_num: number; anuladas_valor: number };
  por_metodo: { metodo: string; subtipo: string | null; total: number }[];
  por_usuario: { usuario_id: string; nombre: string; num: number; total: number }[];
  por_producto: { producto_id: string; nombre: string; cantidad: number; total: number }[];
  egresos: Record<'aprobados' | 'pendientes' | 'rechazados', { num: number; valor: number }>;
  ingresos: { num: number; valor: number };
  rebajas: { unidades: number; valor: number };
  /** REP-02.7; ausente antes de la migración de ajustes. */
  aumentos?: { unidades: number; valor: number };
  /** PROMO-05.3 */
  promociones: { unidades: number; valor: number };
}

const METODO: Record<string, string> = { efectivo: 'Efectivo', transferencia: 'Transferencia', datafono: 'Datáfono' };
const SUBTIPO: Record<string, string> = { nequi: 'Nequi', daviplata: 'Daviplata', bancolombia: 'Bancolombia', otro: 'Otra' };

function Indicador({ titulo, valor, detalle, prueba }: { titulo: string; valor: string; detalle?: string; prueba: string }) {
  return (
    <div data-testid={prueba} className="rounded-xl border border-linea bg-superficie p-4">
      <p className="text-sm text-texto-suave">{titulo}</p>
      <p className="cifra mt-1 text-2xl font-semibold tracking-tight">{valor}</p>
      {detalle && <p className="cifra text-sm text-texto-suave">{detalle}</p>}
    </div>
  );
}

function Tabla({ titulo, columnas, children, vacia }: { titulo: string; columnas: string[]; children: ReactNode; vacia: boolean }) {
  const id = useId();
  return (
    <section className="rounded-xl border border-linea bg-superficie p-4">
      <h2 id={id} className="mb-2 text-lg font-semibold">
        {titulo}
      </h2>
      {vacia ? (
        <p className="text-texto-suave">Sin datos en este rango.</p>
      ) : (
        <div className="overflow-x-auto">
          <table aria-labelledby={id} className="w-full text-left">
            <thead>
              <tr className="border-b border-linea text-sm text-texto-suave">
                {columnas.map((c, i) => (
                  <th key={c} scope="col" className={`py-1 font-medium ${i > 0 ? 'text-right' : ''}`}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">{children}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const celda = 'py-1.5 text-right cifra';

/** Tablero por rango de fechas en Bogotá (REP-02). */
export function TableroPage() {
  const { cliente } = useSesion();
  const [rango, setRango] = useState<Rango>(() => atajosRango().hoy);
  const consulta = useQuery({
    queryKey: ['tablero', rango.desde, rango.hasta],
    queryFn: () => cliente.pedir<Tablero>('GET', '/tablero', { consulta: { ...rango } }),
  });
  const t = consulta.data;

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">Tablero</h1>
      <RangoFechas valor={rango} alCambiar={setRango} />

      {consulta.isPending ? (
        <Cargando />
      ) : consulta.isError ? (
        <ErrorCarga mensaje={mensajeDeError(consulta.error)} alReintentar={() => void consulta.refetch()} />
      ) : !t ? (
        <Vacio>Sin datos.</Vacio>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
            <Indicador prueba="kpi-total" titulo="Total vendido" valor={formatoCOP(t.ventas.total)} />
            <Indicador prueba="kpi-ventas" titulo="Ventas" valor={String(t.ventas.num)} />
            <Indicador prueba="kpi-ticket" titulo="Ticket promedio" valor={formatoCOP(t.ventas.ticket_promedio)} />
            <Indicador prueba="kpi-anuladas" titulo="Anuladas" valor={String(t.ventas.anuladas_num)} detalle={formatoCOP(t.ventas.anuladas_valor)} />
            {/* REP-02.5 */}
            <Indicador
              prueba="kpi-rebajas"
              titulo="Rebajas"
              valor={formatoCOP(t.rebajas.valor)}
              detalle={`${t.rebajas.unidades} ${t.rebajas.unidades === 1 ? 'unidad' : 'unidades'}`}
            />
            {/* REP-02.7: aparte de las rebajas */}
            <Indicador
              prueba="kpi-aumentos"
              titulo="Aumentos"
              valor={formatoCOP(t.aumentos?.valor ?? 0)}
              detalle={`${t.aumentos?.unidades ?? 0} ${t.aumentos?.unidades === 1 ? 'unidad' : 'unidades'}`}
            />
            {/* PROMO-05.3: aparte de las rebajas */}
            <Indicador
              prueba="kpi-promociones"
              titulo="Promociones"
              valor={formatoCOP(t.promociones.valor)}
              detalle={`${t.promociones.unidades} ${t.promociones.unidades === 1 ? 'unidad' : 'unidades'}`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Tabla titulo="Ventas por método de pago" columnas={['Método', 'Total']} vacia={t.por_metodo.length === 0}>
              {t.por_metodo.map((m) => (
                <tr key={`${m.metodo}-${m.subtipo}`}>
                  <td className="py-1.5">
                    {METODO[m.metodo]}
                    {m.subtipo ? ` · ${SUBTIPO[m.subtipo]}` : ''}
                  </td>
                  <td className={celda}>{formatoCOP(m.total)}</td>
                </tr>
              ))}
            </Tabla>

            <Tabla titulo="Egresos e ingresos" columnas={['Concepto', 'Cantidad', 'Valor']} vacia={false}>
              {(
                [
                  ['Egresos aprobados', t.egresos.aprobados],
                  ['Egresos pendientes', t.egresos.pendientes],
                  ['Egresos rechazados', t.egresos.rechazados],
                  ['Ingresos', t.ingresos],
                ] as const
              ).map(([etiqueta, v]) => (
                <tr key={etiqueta}>
                  <td className="py-1.5">{etiqueta}</td>
                  <td className={celda}>{v.num}</td>
                  <td className={celda}>{formatoCOP(v.valor)}</td>
                </tr>
              ))}
            </Tabla>

            <Tabla titulo="Ventas por usuario" columnas={['Usuario', 'Ventas', 'Total']} vacia={t.por_usuario.length === 0}>
              {t.por_usuario.map((u) => (
                <tr key={u.usuario_id}>
                  <td className="py-1.5">{u.nombre}</td>
                  <td className={celda}>{u.num}</td>
                  <td className={celda}>{formatoCOP(u.total)}</td>
                </tr>
              ))}
            </Tabla>

            <Tabla titulo="Ventas por producto" columnas={['Producto', 'Unidades', 'Total']} vacia={t.por_producto.length === 0}>
              {t.por_producto.map((p) => (
                <tr key={p.producto_id}>
                  <td className="py-1.5">{p.nombre}</td>
                  <td className={celda}>{p.cantidad}</td>
                  <td className={celda}>{formatoCOP(p.total)}</td>
                </tr>
              ))}
            </Tabla>
          </div>
        </>
      )}
    </section>
  );
}
