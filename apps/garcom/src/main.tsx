import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('garcom', () => import('./render'), import.meta.env.DEV);
