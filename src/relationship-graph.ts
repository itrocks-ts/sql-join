import { Dependencies }          from './dependencies'
import { depends }               from './dependencies'
import { Join }                  from './join'
import { JoinMode }              from './join'
import { JoinType }              from './join'
import { defaultRelationshipOf } from './relationship'
import { Multiplicity }          from './relationship'
import { Relationship }          from './relationship'
import { RelationshipError }     from './relationship'

export type GraphPath<T, C> = {
	readonly alias           : string
	readonly definition      : C
	readonly joins           : readonly Join<T | undefined, C>[]
	readonly multiplicity    : Multiplicity
	readonly optional        : boolean
	readonly parentPath      : string
	readonly path            : string
	readonly relationship?   : Relationship
	readonly tableDefinition?: T
}

export class RelationshipGraph<T = unknown, C = unknown>
{

	private readonly dependencies: Dependencies<T, C>
	private readonly paths = new Map<string, GraphPath<T, C>>()
	private readonly orderedJoins: Join<T | undefined, C>[] = []

	constructor(readonly root: T, paths: readonly string[] = [], readonly aliasPrefix = '')
	{
		this.dependencies = { ...depends } as Dependencies<T, C>
		// Validate the complete request before registration; aliases depend only on sorted full paths.
		for (const path of paths) {
			if ((typeof path !== 'string') || path.split('.').some(segment => !segment.length)) {
				throw new RelationshipError('invalid-path', String(path))
			}
		}
		for (const path of [...new Set(paths)].sort()) this.resolve(path)
	}

	getOrderedJoins(): readonly Join<T | undefined, C>[]
	{
		return Object.freeze([...this.orderedJoins])
	}

	getPath(path: string): GraphPath<T, C>
	{
		const resolved = this.paths.get(path)
		if (!resolved) throw new RelationshipError('invalid-path', path)
		return resolved
	}

	getPaths(): ReadonlyMap<string, GraphPath<T, C>>
	{
		return new Map(this.paths)
	}

	rootAlias(): string
	{
		return `${this.aliasPrefix}t0`
	}

	toSql(): string
	{
		return this.orderedJoins.map(join => join.toSql()).join('\n')
	}

	private resolve(path: string): GraphPath<T, C>
	{
		const existing = this.paths.get(path)
		if (existing) return existing
		const dot        = path.lastIndexOf('.')
		const parentPath = (dot < 0) ? '' : path.slice(0, dot)
		const column     = path.slice(dot + 1)
		const parent     = parentPath ? this.resolve(parentPath) : undefined
		const table      = parent ? parent.tableDefinition : this.root
		const dep        = this.dependencies
		const embedded   = parent && dep.embeddedColumnOf?.(parent.definition, column)
		if ((table === undefined) && !embedded) throw new RelationshipError('invalid-path', path)
		const definition = embedded ?? dep.columnDefinitionOf(table!, column)
		if (definition === undefined) throw new RelationshipError('invalid-path', path)
		let alias             = parent?.alias ?? this.rootAlias()
		const ownMultiplicity = dep.multiplicityOf?.(definition) ?? (dep.isCollection(definition) ? 'many' : 'one')
		let multiplicity = (parent?.multiplicity === 'many') || (ownMultiplicity === 'many') ? 'many' as const
			: (parent?.multiplicity === 'unknown') || (ownMultiplicity === 'unknown') ? 'unknown' as const : 'one' as const
		let optional       = parent?.optional ?? false
		let relationship: Relationship | undefined
		let target: T | undefined
		const joins: Join<T | undefined, C>[] = []
		if (!embedded && !dep.isScalar(definition) && !dep.storedAsValueOf(definition)) {
			target = dep.tableDefinitionOf(definition)
			if (target === undefined) throw new RelationshipError('unsupported-relationship', path)
			const supplied = (dep.relationshipOf ?? defaultRelationshipOf)(table!, column, definition)
			relationship = Object.freeze({ ...supplied,
				through: supplied.through ? Object.freeze({ ...supplied.through }) : undefined
			})
			const identifiers = [relationship.leftColumn, relationship.rightColumn]
			if (relationship.through) identifiers.push(...Object.values(relationship.through))
			if (identifiers.some(name => (typeof name !== 'string') || !name.length)) {
				throw new RelationshipError('unsupported-relationship', path)
			}
			multiplicity = (multiplicity === 'many') || (relationship.multiplicity === 'many') ? 'many'
				: (multiplicity === 'unknown') || (relationship.multiplicity === 'unknown') ? 'unknown' : 'one'
			optional           ||= relationship.optional
			let   leftColumn     = relationship.leftColumn
			let   leftDefinition = table
			let   leftTable      = dep.tableOf(table!)
			const mode           = optional ? JoinMode.left : JoinMode.inner
			if (relationship.through) {
				const through = relationship.through
				const link    = new Join<T | undefined, C>({
					leftAlias: alias, leftColumn, leftTable, leftTableDefinition: leftDefinition, mode,
					rightAlias: this.nextAlias(), rightColumn: through.leftColumn, rightTable: through.table,
					rightTableDefinition: undefined, type: JoinType.link
				})
				joins.push(link)
				this.orderedJoins.push(link)
				alias = link.rightAlias
				leftColumn = through.rightColumn
				leftTable = through.table
				leftDefinition = undefined
			}
			const join = new Join<T | undefined, C>({
				leftAlias: alias, leftColumn, leftColumnDefinition: definition,
				leftTable, leftTableDefinition: leftDefinition, mode,
				rightAlias: this.nextAlias(), rightColumn: relationship.rightColumn,
				rightTable: dep.tableOf(target), rightTableDefinition: target, type: JoinType.object
			})
			joins.push(join)
			this.orderedJoins.push(join)
			alias = join.rightAlias
		}
		const resolved = Object.freeze({
			alias, definition, joins: Object.freeze(joins), multiplicity, optional, parentPath, path,
			relationship, tableDefinition: target
		})
		this.paths.set(path, resolved)
		return resolved
	}

	private nextAlias(): string
	{
		return `${this.aliasPrefix}t${this.orderedJoins.length + 1}`
	}

}
