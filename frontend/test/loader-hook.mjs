import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const EXTENSIONS = ['.ts', '.tsx', '.js', '.mjs', '/index.ts', '/index.tsx'];

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    if (err.code === 'ERR_MODULE_NOT_FOUND') {
      let candidate = specifier;

      if (candidate.startsWith('@/')) {
        candidate = path.resolve(process.cwd(), 'src', candidate.slice(2));
      } else if (context.parentURL && candidate.startsWith('.')) {
        const parentDir = path.dirname(fileURLToPath(context.parentURL));
        candidate = path.resolve(parentDir, candidate);
      } else if (path.isAbsolute(candidate)) {
        // already absolute
      } else {
        throw err;
      }

      for (const ext of EXTENSIONS) {
        const candidateWithExt = candidate + ext;
        if (fs.existsSync(candidateWithExt)) {
          return nextResolve(pathToFileURL(candidateWithExt).href, context);
        }
      }
    }
    throw err;
  }
}
