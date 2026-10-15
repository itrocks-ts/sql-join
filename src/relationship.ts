import { depends } from './dependencies'

export type Multiplicity = 'one' | 'many' | 'unknown'

export type RelationshipMapping = {
	readonly leftColumn:  string
	readonly rightColumn: string
	readonly through?:   {
		readonly leftColumn:  string
		readonly rightColumn: string
		readonly table:       string
	}
}

export type Relationship = RelationshipMapping & {
	readonly cardinality?: 'one-to-one' | 'one-to-many' | 'many-to-one' | 'many-to-many' | 'unknown'
	readonly inverse?:     string
	readonly multiplicity: Multiplicity
	readonly optional:     boolean
}

export type RelationshipErrorCode = 'ambiguous-type' | 'invalid-path' | 'unsupported-relationship'

export function defaultRelationshipOf(table: unknown, column: string, definition: unknown): Relationship
{
	const multiple = depends.isCollection(definition)
	const inverse  = multiple || depends.componentOf(table, column)
	const right    = inverse ? depends.rightColumnDefinitionOf(definition) : undefined
	if (inverse && (right === undefined)) throw new RelationshipError('unsupported-relationship', column)
	return {
		leftColumn:   inverse ? 'id' : depends.columnOf(definition),
		multiplicity: multiple ? 'many' : 'one',
		optional:     !depends.requiredOf(table, column),
		rightColumn:  inverse ? depends.columnOf(right) : 'id'
	}
}

export class RelationshipError extends Error
{

	constructor(readonly code: RelationshipErrorCode, readonly path: string, options?: ErrorOptions)
	{
		super(`${code}: ${path}`, options)
		this.name = 'RelationshipError'
	}

}
