import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('recepcao', () => import('./render'), import.meta.env.DEV);
