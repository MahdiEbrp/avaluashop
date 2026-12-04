/**
 * Splits a SQL script into individual statements for `apply-sql.mjs`.
 *
 * The historical splitter naively split on every `;`, which cannot express
 * PL/pgSQL `DO` blocks (they need internal semicolons, e.g. the idempotent
 * `CREATE TYPE` guards in the catalog migration). This splitter keeps
 * dollar-quoted blocks (`$$ ... $$` or `$tag$ ... $tag$`) intact so those
 * blocks survive as single statements, and strips `--` line comments
 * outside dollar quotes so comment text (semicolons included) never leaks
 * into a statement. Everywhere else the behaviour is unchanged: split on
 * `;`. Known limitation: a `$$` sequence inside a single-quoted string
 * literal outside dollar quotes would be mistaken for a dollar-quote
 * delimiter (no shipped migration contains one).
 */

// Matches the dollar-quote tag starting at position `i`, if any. Tags follow
// the PostgreSQL rules: `$$`, or `$` + letter/underscore + identifier chars
// + `$`. A tag never starts with a digit, so `$1`-style placeholders and
// stray `$` characters are not mistaken for openings.
function dollarTagAt(sql, i) {
   if (sql[i + 1] === '$') return '$$'
   const match = /^\$[A-Za-z_\u0080-\uFFFF][A-Za-z0-9_\u0080-\uFFFF]*\$/.exec(sql.slice(i, i + 64))
   return match ? match[0] : null
}

/**
 * @param {string} sql full script text
 * @returns {string[]} trimmed, non-empty statements in source order
 */
export function splitStatements(sql) {
   const statements = []
   let current = ''
   let dollarTag = null
   let i = 0
   while (i < sql.length) {
      const ch = sql[i]
      if (dollarTag !== null) {
         // Inside a dollar-quoted block only the matching closing tag ends it;
         // every other character (semicolons included) is body content.
         if (sql.startsWith(dollarTag, i)) {
            current += dollarTag
            i += dollarTag.length
            dollarTag = null
         } else {
            current += ch
            i += 1
         }
         continue
      }
      if (ch === '-' && sql[i + 1] === '-') {
         // `--` line comment: drop it up to the end of the line. Comments
         // never open dollar quotes and never contain statement endings,
         // so nothing of them belongs in the emitted statement.
         const newline = sql.indexOf('\n', i)
         i = newline === -1 ? sql.length : newline
         continue
      }
      const tag = ch === '$' ? dollarTagAt(sql, i) : null
      if (tag !== null) {
         dollarTag = tag
         current += tag
         i += tag.length
         continue
      }
      if (ch === ';') {
         statements.push(current)
         current = ''
         i += 1
         continue
      }
      current += ch
      i += 1
   }
   statements.push(current)
   return statements.map((statement) => statement.trim()).filter((statement) => statement.length > 0)
}
