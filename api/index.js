// Vercel function. `npm run build` bundles the server into dist/server/vercel.js first.
import { handleVercel } from '../dist/server/vercel.js';

export const GET = (req) => handleVercel(req);
export const POST = (req) => handleVercel(req);
