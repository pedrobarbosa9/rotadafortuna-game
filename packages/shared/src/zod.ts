import { z } from 'zod';

// Sem isto o Zod testa `new Function` ao carregar, o que a política de segurança da página recusa.
z.config({ jitless: true });

export { z };
