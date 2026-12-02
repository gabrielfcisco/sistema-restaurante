import { iniciarAplicativo } from '@restaurante/api-client/instalacao';
void iniciarAplicativo('administracao', () => import('./render'), import.meta.env.DEV);
