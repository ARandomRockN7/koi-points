import { readFileSync, writeFileSync } from 'node:fs';
const sql = readFileSync('src/server/working-schema.sql', 'utf8');
writeFileSync(
  'src/server/working-schema.ts',
  `// Generated from working-schema.sql by npm run schema.\nexport default ${JSON.stringify(sql)};\n`,
);
