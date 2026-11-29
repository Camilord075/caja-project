import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// Las pruebas que montan la app completa pueden tardar más de 1 s cuando corre toda la suite en paralelo.
configure({ asyncUtilTimeout: 3000 });

afterEach(() => cleanup());
