import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('bar', () => import('./render'), import.meta.env.DEV);
