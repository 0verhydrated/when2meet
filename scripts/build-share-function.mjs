import {build} from 'esbuild';
await build({entryPoints:['supabase/functions/meeting-share/index.ts'],outfile:'.local/meeting-share/index.ts',bundle:true,platform:'neutral',format:'esm',target:'es2022',external:['npm:*']});
console.log('Prepared .local/meeting-share/index.ts');
