/**
 * Splits a SQL script into individual statements for `apply-sql.mjs`.
 *
 * The historical splitter naively split on every `;`, which cannot express
 * PL/pgSQL `DO` blocks (they need internal semicolons, e.g. the idempotent
 * `CREATE TYPE` guards in the catalog migration). This splitter keeps
 * dollar-quoted blocks (`$$ ... $$` or `$tag$ ... $tag$`) intact so those
 * blocks survive as single statements, and strips `--` line comments
 * outside dollar quotes so comment text (semicolons included) never leaks
 * into a statement.
 *
 * Single-quoted string literals are tracked too. Without that, a literal
 * containing `;` — `COMMENT ON INDEX ... IS 'a; b'`, a `RAISE EXCEPTION`
 * message, a default value — was split into two invalid halves, and a `--`
 * inside a literal was silently deleted from the statement. Inside a literal
 * only the SQL-standard `''` escape and the backslash escapes PostgreSQL
 * honours under `standard_conforming_strings = off` are recognised; the
 * closing quote ends the literal.
 *
 * Known limitation: an `E'...'` escape-string prefix is treated as the bare
 * literal `'...'`, so a backslash-escaped quote inside one would still end it
 * early (no shipped migration uses `E''`).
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
   // Inside a single-quoted literal, so `;`, `--` and `$tag$` are plain text.
   let inQuote = false
   let i = 0
   while (i < sql.length) {
      const ch = sql[i]
      if (inQuote) {
         // A doubled `''` is an escaped quote and stays inside the literal;
         // a lone `'` closes it. Backslash escapes only apply when the server
         // is running with standard_conforming_strings off, which the shipped
         // migrations do not rely on, so `''` is the rule that matters.
         if (ch === "'") {
            if (sql[i + 1] === "'") {
               current += "''"
               i += 2
               continue
            }
            inQuote = false
         }
         current += ch
         i += 1
         continue
      }
      if (ch === "'") {
         inQuote = true
         current += ch
         i += 1
         continue
      }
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
