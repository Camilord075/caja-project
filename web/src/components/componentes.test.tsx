import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Avisos, useAvisos } from './Avisos';
import { Boton } from './Boton';
import { Campo } from './Campo';
import { CampoMonto } from './CampoMonto';
import { Confirmar } from './Confirmar';
import { ErrorCarga } from './ErrorCarga';
import { Modal } from './Modal';
import { Paginacion } from './Paginacion';
import { Selector } from './Selector';

describe('Boton', () => {
  it('mientras carga queda deshabilitado y lo anuncia', () => {
    render(<Boton cargando>Guardar</Boton>);
    const b = screen.getByRole('button', { name: /guardar/i });
    expect(b).toBeDisabled();
    expect(b).toHaveAttribute('aria-busy', 'true');
  });

  it('por defecto es type="button" para no enviar formularios sin querer', () => {
    render(<Boton>Ok</Boton>);
    expect(screen.getByRole('button')).toHaveAttribute('type', 'button');
  });
});

describe('Campo (NFR-05.2)', () => {
  it('asocia la etiqueta y anuncia el error', () => {
    render(<Campo etiqueta="Usuario" error="Este campo es obligatorio." />);
    const input = screen.getByLabelText('Usuario');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Este campo es obligatorio.');
  });

  it('sin error no marca el campo como inválido', () => {
    render(<Campo etiqueta="Nombre" ayuda="Como aparece en el menú" />);
    const input = screen.getByLabelText('Nombre');
    expect(input).not.toHaveAttribute('aria-invalid');
    expect(input).toHaveAccessibleDescription('Como aparece en el menú');
  });
});

describe('Selector', () => {
  it('asocia la etiqueta al select', () => {
    render(
      <Selector etiqueta="Rol" opciones={[{ valor: 'cajero', texto: 'Cajero' }, { valor: 'admin', texto: 'Admin' }]} />,
    );
    expect(screen.getByLabelText('Rol')).toHaveDisplayValue('Cajero');
  });
});

describe('CampoMonto (NFR-05.4)', () => {
  function Controlado({ alCambiar }: { alCambiar: (v: number | null) => void }) {
    const [valor, setValor] = useState<number | null>(null);
    return (
      <CampoMonto
        etiqueta="Base"
        valor={valor}
        alCambiar={(v) => {
          setValor(v);
          alCambiar(v);
        }}
      />
    );
  }

  it('usa teclado numérico, muestra separadores de miles y entrega un entero', async () => {
    const alCambiar = vi.fn();
    render(<Controlado alCambiar={alCambiar} />);
    const input = screen.getByLabelText('Base');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    await userEvent.type(input, '15000');
    expect(input).toHaveValue('15.000');
    expect(alCambiar).toHaveBeenLastCalledWith(15000);
  });

  it('ignora letras y al borrar todo entrega null', async () => {
    const alCambiar = vi.fn();
    render(<Controlado alCambiar={alCambiar} />);
    const input = screen.getByLabelText('Base');
    await userEvent.type(input, '2a0');
    expect(input).toHaveValue('20');
    await userEvent.clear(input);
    expect(alCambiar).toHaveBeenLastCalledWith(null);
  });
});

describe('Modal', () => {
  function ConDisparador() {
    const [abierto, setAbierto] = useState(false);
    return (
      <>
        <button onClick={() => setAbierto(true)}>Abrir</button>
        <Modal abierto={abierto} titulo="Cobrar" alCerrar={() => setAbierto(false)}>
          <button>Primero</button>
          <button>Último</button>
        </Modal>
      </>
    );
  }

  it('tiene rol de diálogo con título, atrapa el foco y cierra con Esc devolviendo el foco', async () => {
    const usuario = userEvent.setup();
    render(<ConDisparador />);
    const disparador = screen.getByRole('button', { name: 'Abrir' });
    await usuario.click(disparador);

    const dialogo = screen.getByRole('dialog', { name: 'Cobrar' });
    expect(dialogo).toHaveAttribute('aria-modal', 'true');
    const cerrar = screen.getByRole('button', { name: 'Cerrar' });
    expect(cerrar).toHaveFocus();

    await usuario.tab();
    expect(screen.getByRole('button', { name: 'Primero' })).toHaveFocus();
    await usuario.tab();
    expect(screen.getByRole('button', { name: 'Último' })).toHaveFocus();
    await usuario.tab();
    expect(cerrar).toHaveFocus();
    await usuario.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Último' })).toHaveFocus();

    await usuario.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(disparador).toHaveFocus();
  });
});

describe('Confirmar', () => {
  it('llama a alConfirmar o alCancelar', async () => {
    const alConfirmar = vi.fn();
    const alCancelar = vi.fn();
    render(
      <Confirmar abierto titulo="Cerrar turno" textoConfirmar="Sí, cerrar" alConfirmar={alConfirmar} alCancelar={alCancelar}>
        ¿Confirmas que contaste $ 62.000?
      </Confirmar>,
    );
    expect(screen.getByText(/62\.000/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Sí, cerrar' }));
    expect(alConfirmar).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(alCancelar).toHaveBeenCalledOnce();
  });
});

describe('Avisos', () => {
  function Disparar() {
    const { mostrar } = useAvisos();
    return (
      <>
        <button onClick={() => mostrar('exito', 'Venta #12 registrada')}>ok</button>
        <button onClick={() => mostrar('error', 'Sin conexión')}>error</button>
      </>
    );
  }

  it('anuncia los mensajes en regiones aria-live y los quita solos', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const usuario = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(
      <Avisos>
        <Disparar />
      </Avisos>,
    );
    await usuario.click(screen.getByRole('button', { name: 'ok' }));
    await usuario.click(screen.getByRole('button', { name: 'error' }));
    expect(screen.getByRole('status')).toHaveTextContent('Venta #12 registrada');
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión');
    act(() => {
      vi.advanceTimersByTime(7000);
    });
    expect(screen.queryByText('Venta #12 registrada')).not.toBeInTheDocument();
    vi.useRealTimers();
  });
});

describe('ErrorCarga y Paginacion', () => {
  it('ErrorCarga ofrece reintentar', async () => {
    const reintentar = vi.fn();
    render(<ErrorCarga mensaje="Sin conexión." alReintentar={reintentar} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Sin conexión.');
    await userEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(reintentar).toHaveBeenCalled();
  });

  it('Paginacion deshabilita los extremos', async () => {
    const alCambiar = vi.fn();
    render(<Paginacion pagina={1} total={120} tamano={50} alCambiar={alCambiar} />);
    expect(screen.getByText('Página 1 de 3')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Anterior' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Siguiente' }));
    expect(alCambiar).toHaveBeenCalledWith(2);
  });
});
