import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('caixa', () => import('./render'), import.meta.env.DEV);
