import { useId, type ReactNode } from 'react';
import { formatoCOP } from '@caja/shared/cop';
import type { ResumenTurnoCompleto } from '@caja/shared/tipos';
import { Insignia } from '../../components/Estados';
import { formatoFechaHora } from '../../lib/fechas';

/** Etiqueta de la diferencia, siempre con texto (REP-03.3). */
export function EtiquetaDiferencia({ diferencia }: { diferencia: number | null }) {
  if (diferencia === null) return null;
  if (diferencia > 0) return <Insignia tono="alerta">Sobrante</Insignia>;
  if (diferencia < 0) return <Insignia tono="peligro">Faltante</Insignia>;
  return <Insignia tono="exito">Cuadrado</Insignia>;
}

function Seccion({ titulo, children }: { titulo: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-xl border border-linea bg-superficie p-4">
      <h2 id={id} className="mb-2 text-lg font-semibold">
        {titulo}
      </h2>
      <dl className="flex flex-col divide-y divide-linea">{children}</dl>
    </section>
  );
}

function Fila({ etiqueta, valor, fuerte, prueba }: { etiqueta: string; valor: ReactNode; fuerte?: boolean; prueba?: string }) {
  return (
    <div className={`flex items-center justify-between gap-2 py-2 ${fuerte ? 'font-semibold [&>dt]:text-texto' : ''}`} data-testid={prueba}>
      <dt className="text-texto-suave">{etiqueta}</dt>
      <dd className="cifra">{valor}</dd>
    </div>
  );
}

const SUBTIPOS = [
  ['nequi', 'Nequi'],
  ['daviplata', 'Daviplata'],
  ['bancolombia', 'Bancolombia'],
  ['otro', 'Otra transferencia'],
] as const;

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Resumen completo del turno: cuadre de efectivo y otros medios (TURNO-03.3, TURNO-06). */
export function ResumenTurno({ resumen: r }: { resumen: ResumenTurnoCompleto }) {
  const pendientes = r.pendientes.egresos + r.pendientes.anulaciones;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-texto-suave">
        {r.usuario.nombre} · {formatoFechaHora(r.abierto_en)}
        {r.cerrado_en ? ` → ${formatoFechaHora(r.cerrado_en)}` : ''}
      </p>

      {r.estado === 'cerrado_pendiente' && pendientes > 0 && (
        <p className="rounded-md border border-alerta/40 bg-alerta-suave px-4 py-3 text-alerta">
          El turno quedó pendiente de revisión: {plural(r.pendientes.egresos, 'egreso', 'egresos')} y{' '}
          {plural(r.pendientes.anulaciones, 'anulación', 'anulaciones')} por resolver. El esperado y la diferencia pueden cambiar.
        </p>
      )}

      <Seccion titulo="Efectivo">
        <Fila etiqueta="Base" valor={formatoCOP(r.base)} />
        <Fila etiqueta="+ Ventas en efectivo" valor={formatoCOP(r.por_metodo.efectivo)} />
        {r.ingresos_efectivo > 0 && <Fila etiqueta="+ Ingresos" valor={formatoCOP(r.ingresos_efectivo)} />}
        {r.egresos_efectivo.aprobados > 0 && <Fila etiqueta="− Egresos aprobados" valor={formatoCOP(r.egresos_efectivo.aprobados)} />}
        {r.egresos_efectivo.pendientes > 0 && <Fila etiqueta="− Egresos pendientes" valor={formatoCOP(r.egresos_efectivo.pendientes)} />}
        <Fila etiqueta="Esperado" valor={formatoCOP(r.esperado)} fuerte prueba="esperado" />
        {r.contado !== null && <Fila etiqueta="Contado" valor={formatoCOP(r.contado)} fuerte prueba="contado" />}
        {r.diferencia !== null && (
          <Fila
            etiqueta="Diferencia"
            fuerte
            prueba="diferencia"
            valor={
              <span className="flex items-center gap-2">
                {formatoCOP(r.diferencia)} <EtiquetaDiferencia diferencia={r.diferencia} />
              </span>
            }
          />
        )}
      </Seccion>

      <Seccion titulo="Otros medios de pago">
        {SUBTIPOS.filter(([clave]) => r.por_metodo.transferencia[clave] > 0).map(([clave, nombre]) => (
          <Fila key={clave} etiqueta={nombre} valor={formatoCOP(r.por_metodo.transferencia[clave])} />
        ))}
        <Fila etiqueta="Total transferencias" valor={formatoCOP(r.por_metodo.transferencia.total)} fuerte />
        <Fila etiqueta="Datáfono" valor={formatoCOP(r.por_metodo.datafono)} fuerte />
      </Seccion>

      <Seccion titulo="Ventas">
        <Fila etiqueta={plural(r.ventas.num, 'venta', 'ventas')} valor={formatoCOP(r.ventas.total)} fuerte />
        {r.ventas.anuladas_num > 0 && <Fila etiqueta={`Anuladas (${r.ventas.anuladas_num})`} valor={formatoCOP(r.ventas.anuladas_valor)} />}
        {r.ingresos_otros > 0 && <Fila etiqueta="Ingresos por otros medios" valor={formatoCOP(r.ingresos_otros)} />}
        {r.egresos_otros > 0 && <Fila etiqueta="Egresos por otros medios" valor={formatoCOP(r.egresos_otros)} />}
      </Seccion>
    </div>
  );
}
