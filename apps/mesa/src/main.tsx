import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('mesa', () => import('./render'), import.meta.env.DEV);
