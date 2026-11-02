// Importado primeiro no main.tsx e no entrar.ts: os módulos rodam na ordem dos imports, então as
// chaves antigas do navegador (psieasy.*) já viram psixia.* antes de qualquer tela ler (ADR 0023).
import { migrarChavesLocais } from '@psixia/ui';

migrarChavesLocais();
