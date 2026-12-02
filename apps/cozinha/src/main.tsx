import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('cozinha', () => import('./render'), import.meta.env.DEV);
