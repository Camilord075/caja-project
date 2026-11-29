import { Hono } from 'hono';
import type { Entorno } from '../env';

export const salud = new Hono<Entorno>().get('/salud', (c) => c.json({ ok: true }));
