import { QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { RouterProvider, createBrowserRouter } from 'react-router';
import { Avisos } from './components/Avisos';
import { RegistroPWA } from './components/RegistroPWA';
import { crearQueryClient } from './lib/consultas';
import { TemaProvider } from './lib/TemaProvider';
import { crearRutas } from './router';

export function App() {
  const [queryClient] = useState(crearQueryClient);
  const [router] = useState(() => createBrowserRouter(crearRutas()));
  return (
    <TemaProvider>
      <QueryClientProvider client={queryClient}>
        <Avisos>
          <RouterProvider router={router} />
          <RegistroPWA />
        </Avisos>
      </QueryClientProvider>
    </TemaProvider>
  );
}
