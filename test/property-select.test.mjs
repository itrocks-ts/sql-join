import assert            from 'node:assert/strict'
import { createRequire } from 'node:module'
import test              from 'node:test'

const require = createRequire(import.meta.url)
const { Join, Joins, RelationshipError, RelationshipGraph, sqlJoinDependsOn } = require('@itrocks/sql-join')
const city = { table: 'cities', columns: { name: { name: 'name', scalar: true } } }
const address = { table: 'addresses', columns: { city: { name: 'city', required: true, target: city } } }
const line = { table: 'lines', columns: { amount: { name: 'amount', scalar: true },
	owner: { name: 'invoice', scalar: false } } }
const tag = { table: 'tags', columns: { label: { name: 'label', scalar: true } } }
const root = { table: 'invoices', columns: {
	billing: { name: 'billing', target: address },
	delivery: { name: 'delivery', required: true, target: address },
	lines: { name: 'lines', multiple: true, right: line.columns.owner, target: line },
	number: { name: 'number', scalar: true },
	tags: { name: 'tags', multiple: true, target: tag }
} }

// Existing metadata remains usable without supplying any new dependency.
test('deterministic registration shares prefixes and keeps paths to the same type distinct', () => {
	const paths = ['delivery.city.name', 'billing.city', 'number', 'billing.city.name']
	const graph = new RelationshipGraph(root, paths)
	const other = new RelationshipGraph(root, [...paths].reverse())
	assert.equal(graph.toSql(), other.toSql())
	assert.equal(graph.getOrderedJoins().length, 4)
	assert.equal(graph.getPath('billing.city').alias, 't2')
	assert.equal(graph.getPath('billing.city.name').alias, 't2')
	assert.equal(graph.getPath('delivery.city').alias, 't4')
	assert.equal(graph.getPath('billing.city.name').definition, city.columns.name)
	assert.equal(graph.getPath('billing.city').tableDefinition, city)
	assert.ok(Object.isFrozen(graph.getPath('billing')))
	graph.getPaths().clear()
	assert.equal(graph.getPath('billing').alias, 't1')
})

test('an optional ancestor forces every required descendant to remain left joined', () => {
	const graph = new RelationshipGraph(root, ['delivery.city.name', 'billing.city.name'])
	assert.deepEqual(graph.getOrderedJoins().map(join => join.mode), ['LEFT', 'LEFT', 'INNER', 'INNER'])
	assert.equal(graph.getPath('billing.city.name').optional, true)
	assert.equal(graph.getPath('delivery.city.name').optional, false)
})

test('plural inverse facts retain physical columns and accumulated multiplicity', () => {
	const graph = new RelationshipGraph(root, ['lines.amount'])
	assert.equal(graph.getPath('lines.amount').multiplicity, 'many')
	assert.equal(graph.getPath('lines').relationship.multiplicity, 'many')
	assert.equal(graph.toSql(), 'LEFT JOIN `lines` AS `t1` ON `t0`.`id` = `t1`.`invoice_id`')
})

test('nested plural branches and finite cycles retain full paths and inherited multiplicity', () => {
	line.columns.invoice = { name: 'invoice', target: root, required: true }
	const graph = new RelationshipGraph(root, ['lines.invoice.lines.amount', 'lines.invoice.number'])
	assert.equal(graph.getOrderedJoins().length, 3)
	assert.equal(graph.getPath('lines.invoice.lines.amount').multiplicity, 'many')
	assert.equal(graph.getPath('lines.invoice').tableDefinition, root)
	assert.equal(graph.getPath('lines.invoice.lines').alias, 't3')
	assert.equal(graph.getPath('lines.invoice.number').alias, 't2')
})

test('invalid paths and traversal through terminal properties fail before rendering', () => {
	for (const path of ['', '.', '.number', 'number.', 'number..x', 'missing', 'number.x', 'constructor', '__proto__']) {
		assert.throws(() => new RelationshipGraph(root, [path]), error => error instanceof RelationshipError)
	}
})

test('manual aliases reject duplicates and generated aliases skip reserved aliases', () => {
	const joins = new Joins(root)
	const explicit = alias => new Join({ leftAlias: 't0', leftColumn: 'billing_id', leftTable: 'invoices',
		leftTableDefinition: root, rightAlias: alias, rightTable: 'addresses', rightTableDefinition: address })
	assert.throws(() => joins.addJoin(explicit('t0')), /Duplicate join alias/)
	joins.addJoin(explicit('t1'), 'manual')
	assert.throws(() => joins.addJoin(explicit('t1')), /Duplicate join alias/)
	assert.throws(() => joins.addJoin(explicit('other'), 'manual'), /Duplicate join path/)
	assert.equal(joins.add('delivery').rightAlias, 't2')
})

test('physical N-N edges expose both steps and support escaped names and alternate adapters', () => {
	sqlJoinDependsOn({ relationshipOf: (table, name) => ({
		leftColumn: 'root_key', rightColumn: 'tag_key', multiplicity: 'many', optional: true,
		through: { table: 'invoice`tags', leftColumn: 'invoice_ref', rightColumn: 'tag_ref' }
	}) })
	const graph = new RelationshipGraph(root, ['tags.label'], 'q_')
	const edge = graph.getPath('tags')
	assert.equal(edge.joins.length, 2)
	assert.equal(edge.joins[0].type, 'link')
	assert.equal(edge.joins[0].rightTableDefinition, undefined)
	assert.equal(edge.joins[1].rightTableDefinition, tag)
	assert.equal(graph.getPath('tags.label').multiplicity, 'many')
	assert.equal(graph.toSql(), 'LEFT JOIN `invoice``tags` AS `q_t1` ON `q_t0`.`root_key` = `q_t1`.`invoice_ref`\n'
		+ 'LEFT JOIN `tags` AS `q_t2` ON `q_t1`.`tag_ref` = `q_t2`.`tag_key`')
	assert.ok(Object.isFrozen(edge.relationship.through))
})

test('unknown multiplicity remains explicit and malformed physical mappings reject', () => {
	sqlJoinDependsOn({ multiplicityOf: () => 'unknown', relationshipOf: () => ({
		leftColumn: 'foreign_id', rightColumn: 'id', multiplicity: 'unknown', optional: true
	}) })
	assert.equal(new RelationshipGraph(root, ['billing.city.name']).getPath('billing.city.name').multiplicity, 'unknown')
	sqlJoinDependsOn({ relationshipOf: () => ({
		leftColumn: '', rightColumn: 'id', multiplicity: 'one', optional: true
	}) })
	assert.throws(() => new RelationshipGraph(root, ['billing']), /unsupported-relationship/)
})
