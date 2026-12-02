import { defineConfig } from 'tsup';

// O pacote interno contém constantes/funções em runtime, além dos DTOs.
// Incorporá-lo evita depender do workspace no servidor instalado.
export default defineConfig({ noExternal: ['@restaurante/contracts'] });
