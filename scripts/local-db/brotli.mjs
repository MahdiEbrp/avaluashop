/**
 * Decompress `@sparticuz/chromium`'s `al2023.tar.br` into a directory and
 * return its `lib` path.
 *
 * That archive is the Chromium build's runtime support: the binary links
 * against NSPR/NSS, and this is the only copy of those shared objects reachable
 * in an offline sandbox. `decompressBrotli` is exported separately so the
 * extraction can be tested without launching a browser.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { brotliDecompressSync } from 'node:zlib'

const TAR = '/tmp/al2023.tar'
const DIR = '/tmp/al2023-libs'

/** Decompresses the archive and extracts it, returning the directory. */
export async function decompressBrotli(url) {
   mkdirSync(DIR, { recursive: true })

   const compressed = readFileSync(url)
   writeFileSync(TAR, brotliDecompressSync(compressed))

   execFileSync('tar', ['-xf', TAR, '-C', DIR])

   return `${DIR}/lib`
}
