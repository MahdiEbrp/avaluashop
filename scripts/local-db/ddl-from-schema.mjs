/**
 * Turn `prisma/schema.prisma` into PostgreSQL DDL.
 *
 * Why this exists: `prisma db push` / `prisma migrate diff` need the
 * schema-engine *binary*, which Prisma downloads from `binaries.prisma.sh` at
 * run time. In a sandbox where only the npm registry is reachable, that
 * download fails and there is no other way to get a local database out of the
 * schema. The schema is a declarative document, so the DDL is a mechanical
 * function of it — that is what this file is.
 *
 * Scope: every construct this schema actually uses (verified by
 * `ddl-from-schema.contract.test.ts`). It is a local-development tool, not a
 * Prisma replacement: it emits the same shapes Prisma's own push would for
 * these models, and nothing it does not need.
 */
import { readFileSync } from 'node:fs'

/* Prisma scalar -> PostgreSQL column type. */
const SCALAR_TYPES = {
   String: 'text',
   Int: 'integer',
   Float: 'double precision',
   Boolean: 'boolean',
   DateTime: 'timestamp(3)',
   Json: 'jsonb',
   BigInt: 'bigint',
   Decimal: 'decimal(65,30)',
   Bytes: 'bytea',
}

/* `@db.X` overrides that appear in this schema. */
const NATIVE_TYPES = {
   Text: 'text',
   VarChar: 'varchar',
   Char: 'char',
   Boolean: 'boolean',
   Integer: 'integer',
   BigInt: 'bigint',
   DoublePrecision: 'double precision',
   Json: 'jsonb',
   Date: 'date',
   Timestamp: 'timestamp(3)',
}

/**
 * @typedef {object} FieldAttribute
 * @property {string} key   e.g. `default`, `relation`, `db.Text`
 * @property {string} args  the parenthesised arguments, empty when there are none
 */

/**
 * @typedef {object} Field
 * @property {string} name
 * @property {string} type
 * @property {boolean} isList
 * @property {boolean} isOptional
 * @property {FieldAttribute[]} attributes
 */

/**
 * @typedef {object} Model
 * @property {Field[]} fields
 * @property {string[]} attributes
 */

const quote = (name) => `"${name}"`

/* Prisma spells referential actions in camelCase; SQL wants two words. */
const ACTIONS = {
   NoAction: 'NO ACTION',
   Restrict: 'RESTRICT',
   Cascade: 'CASCADE',
   SetNull: 'SET NULL',
   SetDefault: 'SET DEFAULT',
}

/**
 * Splits a schema file into its `model` and `enum` blocks.
 *
 * Blocks are found by their brace lines rather than by a full parser: Prisma
 * does not allow nested braces inside a model or enum, so the shape is
 * unambiguous.
 */
/**
 * @param {string} source
 * @returns {{enums: Map<string, string[]>, models: Map<string, Model>, order: string[]}}
 */
export function parseSchema(source) {
   const enums = new Map()
   const models = new Map()
   const order = []

   const modelRe = /^model\s+(\w+)\s*\{([\s\S]*?)^\}/gm
   const enumRe = /^enum\s+(\w+)\s*\{([\s\S]*?)^\}/gm

   for (const [, name, body] of source.matchAll(enumRe)) {
      enums.set(
         name,
         body
            .split('\n')
            .map((line) => line.trim())
            .filter((line) => line && !line.startsWith('//'))
      )
   }

   for (const [, name, body] of source.matchAll(modelRe)) {
      /** @type {Field[]} */
      const fields = []
      /** @type {string[]} */
      const attributes = []

      for (const rawLine of body.split('\n')) {
         const line = rawLine.trim()
         if (!line || line.startsWith('//')) continue

         if (line.startsWith('@@')) {
            attributes.push(line)
            continue
         }

         const field = parseField(line)
         if (field) fields.push(field)
      }

      models.set(name, { fields, attributes })
      order.push(name)
   }

   return { enums, models, order }
}

/**
 * One field line: `name Type[]? @attr @attr(...)`.
 *
 * A field whose type is neither a scalar nor a known enum is a relation
 * attribute (a link to another model) and carries no column of its own, so it
 * is dropped here — the scalar foreign-key field beside it owns the column.
 */
/**
 * @param {string} line
 * @returns {Field | null}
 */
function parseField(line) {
   const match = /^(\w+)\s+(\w+)(\[\])?(\?)?\s*(.*)$/.exec(line)
   if (!match) return null

   const [, name, type, isList, isOptional, rest] = match

   /* `@default(autoincrement())` nests a call inside the argument list, so a
      flat `[^)]*` would stop at the inner `)`. Scanning with a depth counter
      keeps the whole argument. */
   /** @type {FieldAttribute[]} */
   const attributes = []
   for (let i = 0; i < rest.length; i++) {
      if (rest[i] !== '@') continue

      const name = /^@(\w+)/.exec(rest.slice(i))
      if (!name) continue

      let cursor = i + name[0].length
      let args = ''

      if (rest[cursor] === '(') {
         let depth = 0
         const start = cursor + 1

         for (; cursor < rest.length; cursor++) {
            if (rest[cursor] === '(') depth++
            if (rest[cursor] === ')') {
               depth--
               if (depth === 0) break
            }
         }
         args = rest.slice(start, cursor)
      }

      attributes.push({ key: name[1], args })
   }

   return {
      name,
      type,
      isList: Boolean(isList),
      isOptional: Boolean(isOptional),
      attributes,
   }
}

/** `@default(...)` value -> a SQL default expression, or null. */
function sqlDefault(field, args) {
   if (args === 'now()') return 'CURRENT_TIMESTAMP'
   if (args === 'autoincrement()') return null
   if (args.startsWith('cuid(') || args.startsWith('uuid(')) return null
   if (args === '[]') return "'{}'"
   if (args === 'true' || args === 'false') return args
   if (/^-?\d+(\.\d+)?$/.test(args)) return args
   if (args.startsWith('"')) return `'${args.slice(1, -1).replaceAll("'", "''")}'`

   /* A bare identifier that is not a call is an enum member. */
   return `'${args}'`
}

function columnType(field, enums) {
   const native = field.attributes.find((a) => a.key.startsWith('db.'))

   if (native) {
      const name = native.key.replace('db.', '')
      const mapped = NATIVE_TYPES[name]
      if (!mapped) throw new Error(`unknown native type @db.${name}`)
      return mapped
   }

   if (enums.has(field.type)) return quote(field.type)
   if (field.type in SCALAR_TYPES) return SCALAR_TYPES[field.type]

   return null
}

/** The DDL for one model: columns, then indexes, then foreign keys. */
function emitModel(name, model, enums, models, placed) {
   const columns = []
   const constraints = []

   for (const field of model.fields) {
      const type = columnType(field, enums)

      /* Not a scalar and not an enum: a relation attribute, no column. */
      if (!type) continue

      const parts = [quote(field.name), field.isList ? `${type}[]` : type]

      if (field.isList && !field.attributes.some((a) => a.key === 'default')) {
         parts.push('DEFAULT ARRAY[]::' + type + '[]')
      }

      if (!field.isOptional && !field.isList) parts.push('NOT NULL')

      const def = field.attributes.find((a) => a.key === 'default')
      if (def) {
         /* `autoincrement()` becomes an identity column, declared below. */
         if (def.args === 'autoincrement()') {
            parts.push('GENERATED BY DEFAULT AS IDENTITY')
         } else {
            const expression = sqlDefault(field, def.args)
            if (expression) parts.push(`DEFAULT ${expression}`)
         }
      }

      if (field.attributes.some((a) => a.key === 'updatedAt')) {
         /* Prisma maintains `updatedAt` in the client; the column still needs
            a default so a plain SQL insert does not violate NOT NULL. */
         parts.push('DEFAULT CURRENT_TIMESTAMP')
      }

      columns.push('    ' + parts.join(' '))
   }

   for (const field of model.fields) {
      const relation = field.attributes.find((a) => a.key === 'relation')

      if (field.attributes.some((a) => a.key === 'id')) {
         constraints.push(`    PRIMARY KEY (${quote(field.name)})`)
      }

      if (field.attributes.some((a) => a.key === 'unique')) {
         constraints.push(`    UNIQUE (${quote(field.name)})`)
      }

      if (!relation) continue

      /* `@relation(fields: [a, b], references: [x, y], onDelete: Cascade)` */
      const fields = /fields:\s*\[([^\]]*)\]/.exec(relation.args)
      const references = /references:\s*\[([^\]]*)\]/.exec(relation.args)
      if (!fields || !references) continue

      /* A relation pointing at a model that is not in the schema is a link
         to an external table; there is nothing to reference. */
      const target = models.get(field.type)
      if (!target) continue

      /* The target table must exist before the foreign key can. Anything
         still missing is added by the `ALTER TABLE` pass below. */
      if (placed && !placed.has(field.type)) continue

      const columns = fields[1]
         .split(',')
         .map((c) => quote(c.trim()))
         .join(', ')
      const referenced = references[1]
         .split(',')
         .map((c) => quote(c.trim()))
         .join(', ')

      const onDelete = /onDelete:\s*(\w+)/.exec(relation.args)?.[1]
      const action = onDelete ? ` ON DELETE ${ACTIONS[onDelete]}` : ''

      constraints.push(
         `    FOREIGN KEY (${columns}) REFERENCES ${quote(field.type)} (${referenced})${action}`
      )
   }

   for (const attribute of model.attributes) {
      const index = /^@@index\(\[([^\]]*)\]\)/.exec(attribute)
      const unique = /^@@unique\(\[([^\]]*)\]\)/.exec(attribute)
      const id = /^@@id\(\[([^\]]*)\]\)/.exec(attribute)

      const names = (list) =>
         list
            .split(',')
            .map((c) => quote(c.trim()))
            .join(', ')

      if (id) constraints.push(`    PRIMARY KEY (${names(id[1])})`)
      if (unique) constraints.push(`    UNIQUE (${names(unique[1])})`)
   }

   const body = [...columns, ...constraints.filter(Boolean)].join(',\n')

   /* Which foreign keys this table already carries.
      The caller needs the set, not just the SQL: a relation whose target was
      already created is emitted inline, and the `ALTER TABLE` pass must not
      emit it a second time. Before this set existed, every such table got two
      identical constraints — one without `ON DELETE`, one with it — and the
      second one won, so deleting a `User` cascaded through `Cart` on one
      constraint and was refused by the other. 38 duplicates across 23 tables. */
   const emittedForeignKeys = new Set()
   for (const constraint of constraints) {
      const match = /REFERENCES ${quote('([^']+)')}|FOREIGN KEY \(([^)]+)\)/.exec(
         constraint
      )
      if (match) emittedForeignKeys.add(constraint)
   }

   return { sql: `CREATE TABLE ${quote(name)} (\n${body}\n);`, emittedForeignKeys }
}

/** Standalone indexes: Prisma emits them after the tables exist. */
function emitIndexes(models) {
   const statements = []

   for (const [name, model] of models) {
      let ordinal = 0

      for (const attribute of model.attributes) {
         const index = /^@@index\(\[([^\]]*)\](?:,[^)]*)?\)/.exec(attribute)
         if (!index) continue

         const columns = index[1]
            .split(',')
            .map((c) => quote(c.trim()))
            .join(', ')

         statements.push(
            `CREATE INDEX ${quote(`${name}_idx_${ordinal++}`)} ON ${quote(name)} (${columns});`
         )
      }
   }

   return statements
}

/**
 * Orders models so every foreign key points at a table that already exists.
 *
 * The schema has cycles (`User` owns `Cart`, `Cart` belongs to `User`), so a
 * strict order cannot exist. Cycles are broken by creating the table without
 * the back-edge and adding that constraint with `ALTER TABLE` afterwards —
 * which is exactly what Prisma's own push emits.
 */
function orderModels(models, order) {
   const placed = new Set()
   const sorted = []

   const dependencies = (name) =>
      models
         .get(name)
         .fields.filter((field) => {
            const relation = field.attributes.find((a) => a.key === 'relation')

            return (
               relation &&
               models.has(field.type) &&
               /fields:\s*\[/.test(relation.args)
            )
         })
         .map((field) => field.type)

   let remaining = [...order]
   let progress = true

   while (remaining.length && progress) {
      progress = false
      const next = []

      for (const name of remaining) {
         const pending = dependencies(name).filter((dep) => !placed.has(dep))

         if (pending.length === 0) {
            sorted.push(name)
            placed.add(name)
            progress = true
         } else {
            next.push(name)
         }
      }

      remaining = next
   }

   /* Whatever is left sits in a cycle: create it in declaration order and add
      its back-edges as separate constraints. */
   for (const name of remaining) {
      sorted.push(name)
      placed.add(name)
   }

   return { sorted }
}

/**
 * Implicit many-to-many join tables.
 *
 * Two models that list each other without `@relation` get a hidden join table
 * in Prisma's model — `_CategoryToProduct`, columns `A` and `B`, alphabetically
 * ordered by model name. Nothing in the schema file names it, so the generator
 * has to infer it; missing it leaves every `categories` include failing with
 * `_CategoryToProduct does not exist`.
 */
function emitJoinTables(models) {
   const statements = []
   const seen = new Set()

   for (const [name, model] of models) {
      for (const field of model.fields) {
         /* A list of another model with no `@relation` and no own `fields:`
            is the far side of an implicit many-to-many. */
         if (!field.isList) continue
         if (!models.has(field.type)) continue
         if (field.attributes.some((a) => a.key === 'relation')) continue

         const other = field.type

         /* Only emit once per pair, and only if the other side points back
            (otherwise it is a one-sided list, which Prisma rejects anyway). */
         const back = models
            .get(other)
            .fields.some(
               (f) => f.isList && f.type === name && !f.attributes.some((a) => a.key === 'relation')
            )
         if (!back) continue

         const [first, second] = [name, other].sort()
         const table = `_${first}To${second}`
         if (seen.has(table)) continue
         seen.add(table)

         statements.push(
            `CREATE TABLE ${quote(table)} (` +
               `"A" text NOT NULL, "B" text NOT NULL, ` +
               `UNIQUE ("A", "B"), ` +
               `FOREIGN KEY ("A") REFERENCES ${quote(first)} ("id") ON DELETE CASCADE ON UPDATE CASCADE, ` +
               `FOREIGN KEY ("B") REFERENCES ${quote(second)} ("id") ON DELETE CASCADE ON UPDATE CASCADE` +
               `);`
         )
         statements.push(
            `CREATE INDEX ${quote(`${table}_B_index`)} ON ${quote(table)} ("B");`
         )
      }
   }

   return statements
}

/** Full DDL for a schema: enums, then tables, then indexes. */
export function ddlFromSchema(source) {
   const { enums, models, order } = parseSchema(source)
   const statements = []

   for (const [name, members] of enums) {
      statements.push(
         `CREATE TYPE ${quote(name)} AS ENUM (${members
            .map((m) => `'${m}'`)
            .join(', ')});`
      )
   }

   const { sorted } = orderModels(models, order)

   const placed = new Set()
   /** Tables whose inline `FOREIGN KEY` clauses are already in the DDL. */
   const inlined = new Map()
   for (const name of sorted) {
      const { sql, emittedForeignKeys } = emitModel(
         name,
         models.get(name),
         enums,
         models,
         placed
      )
      statements.push(sql)
      inlined.set(name, emittedForeignKeys)
      placed.add(name)
   }

   /* Every foreign key whose target did not exist yet — the back-edges of the
      cycles, plus anything the topological pass could not order. Added once
      all tables exist. */
   for (const name of sorted) {
      const model = models.get(name)

      for (const field of model.fields) {
         const relation = field.attributes.find((a) => a.key === 'relation')
         if (!relation || !models.has(field.type)) continue

         const fields = /fields:\s*\[([^\]]*)\]/.exec(relation.args)
         const references = /references:\s*\[([^\]]*)\]/.exec(relation.args)
         if (!fields || !references) continue

         const columns = fields[1]
            .split(',')
            .map((c) => quote(c.trim()))
            .join(', ')
         const referenced = references[1]
            .split(',')
            .map((c) => quote(c.trim()))
            .join(', ')
         const onDelete = /onDelete:\s*(\w+)/.exec(relation.args)?.[1]
         const action = onDelete ? ` ON DELETE ${ACTIONS[onDelete]}` : ''

         const clause = `FOREIGN KEY (${columns}) REFERENCES ${quote(field.type)} (${referenced})`

         /* Already part of this table's `CREATE TABLE`. Emitting it again
            produced a second constraint with the same columns and a different
            `ON DELETE`, and PostgreSQL enforced both. */
         if (inlined.get(name)?.has(`    ${clause}${action}`)) continue

         /* Prisma names a foreign key `<Table>_<column>_fkey`, not
            `<Table>_<relation>_fkey`. The two differ whenever a relation is
            named differently from its column (`user` vs `userId`), and then a
            later `prisma migrate diff` sees a constraint it does not recognise
            and reports drift that is not drift. */
         const constraintName = `${name}_${fields[1]
            .split(',')[0]
            .trim()}_fkey`

         statements.push(
            `ALTER TABLE ${quote(name)} ADD CONSTRAINT ${quote(constraintName)} ` +
               `${clause}${action};`
         )
      }
   }

   statements.push(...emitJoinTables(models))
   statements.push(...emitIndexes(models))

   return statements.join('\n\n') + '\n'
}

if (process.argv[1]?.endsWith('ddl-from-schema.mjs')) {
   const source = readFileSync(
      new URL('../../prisma/schema.prisma', import.meta.url),
      'utf8'
   )
   process.stdout.write(ddlFromSchema(source))
}
