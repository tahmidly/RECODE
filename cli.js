import { convert } from './src/pipeline.js';
const url = process.argv[2];
if (!url) { console.log('Usage: npm run convert -- https://example.com'); process.exit(1); }
try { console.log(await convert(/^https?:/.test(url) ? url : 'https://' + url, m => console.log('-', m))); }
catch (e) { console.error(e.stack); process.exit(1); }
