# Dependency configuration

`@itrocks/sql-join` resolves application metadata through dependencies supplied
to `sqlJoinDependsOn()`. Call it before constructing the first `Joins` instance
when overriding the defaults.

## Defaults

The default configuration accepts table definitions with a `columns` record
and column definitions with conventional metadata properties:

| Dependency | Default behaviour |
|---|---|
| `columnDefinitionOf` | Reads the named entry from `tableDefinition.columns`. |
| `columnDefinitionsOf` | Reads `tableDefinition.columns`, or an empty record. |
| `columnOf` | Reads `name` and appends `_id` for relationships. |
| `componentOf` | Reads `component` from the column named in the table definition. |
| `isCollection` | Reads `multiple`, or checks whether `kind` is `collection`. |
| `isScalar` | Reads `scalar`, or infers it from `kind` and the absence of `target`. |
| `quoteIdentifier` | Quotes identifiers with backticks and doubles embedded backticks. |
| `renderSql` | Converts the value to a string. |
| `requiredOf` | Reads `required` from the column named in the table definition. |
| `rightColumnDefinitionOf` | Reads `right`. |
| `splitColumnPath` | Splits on the last dot outside parentheses. |
| `storedAsValueOf` | Reads `storedAsValue`, then `stored`. |
| `tableDefinitionOf` | Reads `target`. |
| `tableOf` | Reads `table`, or converts the definition to a string. |

`componentOf` and `requiredOf` receive the table definition and column name,
matching metadata accessors that operate on a target and property. Other
column dependencies receive the already resolved column definition.

## Generic configuration

Supply only the dependencies whose defaults do not match your metadata:

```ts
import { sqlJoinDependsOn } from '@itrocks/sql-join'

sqlJoinDependsOn<TableDefinition, ColumnDefinition>({
	columnDefinitionOf:  (table, property) => table.properties[property],
	columnDefinitionsOf: table => table.properties,
	componentOf:         (table, property) => table.properties[property].component,
	isCollection:        property => property.collection,
	isScalar:            property => property.primitive,
	requiredOf:          (table, property) => table.properties[property].required,
	tableDefinitionOf:   property => property.target,
	tableOf:             table => table.sqlName
})
```

Partial configuration preserves the defaults for omitted dependencies.

## it.rocks framework configuration

The framework supplies these mappings in its composition root:

- `columnDefinitionOf` reads the named entry returned by `columnDefinitionsOf`.
- `columnDefinitionsOf`, `columnOf`, `rightColumnDefinitionOf`,
  `tableDefinitionOf`, and `tableOf` come from the framework's
  [SQL JOIN reflection adapter](https://github.com/itrocks-ts/framework/blob/main/src/sql-join-dependencies.ts).
- `componentOf` is supplied directly by
  [`componentOf` from `@itrocks/composition`](https://github.com/itrocks-ts/composition#componentof).
- `isCollection` reads reflected relation target multiplicity.
- `isScalar` distinguishes scalar metadata from relations, rejecting unresolved or ambiguous targets.
- `requiredOf` is supplied directly by
  [`requiredOf` from `@itrocks/required`](https://github.com/itrocks-ts/required#requiredof).
- `storedAsValueOf` uses
  [`storeOf` from `@itrocks/store`](https://github.com/itrocks-ts/store#storeof)
  to check whether the reflected target type is stored.

See the current
[`bind()` implementation](https://github.com/itrocks-ts/framework/blob/main/src/dependencies.ts)
for the source of truth.

## Relationship planning dependencies

`RelationshipGraph` uses the same metadata port as `Joins`, with two additional hooks:

- `multiplicityOf(definition)` returns `one`, `many` or `unknown` for every path segment, including scalar collections.
  The default maps `isCollection` to `many`, otherwise `one`.
- `relationshipOf(table, column, definition)` returns a `Relationship` with physical endpoint columns, optional link
  table mapping, target multiplicity, optionality and optional logical inverse/cardinality facts.
  The default reuses `isCollection`, `componentOf`, `rightColumnDefinitionOf`, `columnOf` and `requiredOf`.
  Direct relations join the local column to target `id`; inverse collections/components join local `id` to the
  back-reference column. Missing back-references reject explicitly.

A consumer may supply a neutral schema adapter without reflection or framework imports:

```ts
sqlJoinDependsOn<TableDefinition, ColumnDefinition>({
	relationshipOf: (table, name, property) => ({
		leftColumn: 'id',
		multiplicity: 'many',
		optional: true,
		rightColumn: 'id',
		through: { table: 'order_tag', leftColumn: 'order_id', rightColumn: 'tag_id' }
	})
})
```

The framework binds both hooks through its public `@itrocks/framework/sql-relationships` adapter.
It reuses `reflect-path` multiplicity and relation facts, `Component`/`Composite` back-references and existing MySQL
link naming. Its schema mapping hook handles custom tables/columns and otherwise ambiguous relationships.
See the [framework adapter documentation](https://github.com/itrocks-ts/framework/blob/main/docs/sql-relationships.md).
The graph never derives physical identifiers from user path text. Metadata names are quoted by `quoteIdentifier`.

## Embedded values

The optional `embeddedColumnOf(parentDefinition, name)` dependency resolves a child stored inside a value column.
The graph retains the parent SQL alias and creates no relationship join for that child. Return `undefined` when the
parent is not an embedded value or the child is unknown.
