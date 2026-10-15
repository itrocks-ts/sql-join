import { Dependencies }          from '@itrocks/sql-join'
import { GraphPath }             from '@itrocks/sql-join'
import { Relationship }          from '@itrocks/sql-join'
import { RelationshipGraph }     from '@itrocks/sql-join'
import { RelationshipMapping }   from '@itrocks/sql-join'
import { sqlJoinDependsOn }       from '@itrocks/sql-join'

type Table = { columns: Record<string, Column>, table: string }
type Column = { name: string, target?: Table }

const mapping: RelationshipMapping = { leftColumn: 'id', rightColumn: 'owner_id' }
const relationship: Relationship = { ...mapping, multiplicity: 'many', optional: true }
const table: Table = { columns: {}, table: 'roots' }
const graph = new RelationshipGraph<Table, Column>(table)
const path: GraphPath<Table, Column> = graph.getPath('owner')
const definition: Column = path.definition
const target: Table | undefined = path.tableDefinition
void definition
void target
sqlJoinDependsOn<Table, Column>({ relationshipOf: () => relationship })
// @ts-expect-error Public relation facts are immutable.
relationship.multiplicity = 'one'
// @ts-expect-error Physical mappings require both endpoint columns.
const missing: RelationshipMapping = { leftColumn: 'id' }
// @ts-expect-error Logical paths cannot be rewritten after planning.
path.path = 'other'
void missing

// Existing complete dependency records remain assignable without the additive hooks.
const legacy = {} as Omit<Dependencies<Table, Column>, 'multiplicityOf' | 'relationshipOf'>
const compatible: Dependencies<Table, Column> = legacy
void compatible
