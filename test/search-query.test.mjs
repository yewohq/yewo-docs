import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sanitizeSearchQuery } from '../lib/search-query.mjs'

test('keeps an ordinary documentation search', () => {
  assert.equal(sanitizeSearchQuery('how do i run a journey test'), 'how do i run a journey test')
})

test('keeps the words a credential filter is tempted to reject', () => {
  // These are page titles in this documentation.
  assert.equal(sanitizeSearchQuery('use a password in a journey'), 'use a password in a journey')
  assert.equal(sanitizeSearchQuery('secrets'), 'secrets')
  assert.equal(sanitizeSearchQuery('api key'), 'api key')
})

test('collapses whitespace', () => {
  assert.equal(sanitizeSearchQuery('  quick   start\n'), 'quick start')
})

test('records nothing for empty, missing or single-character input', () => {
  assert.equal(sanitizeSearchQuery(undefined), null)
  assert.equal(sanitizeSearchQuery(''), null)
  assert.equal(sanitizeSearchQuery('   '), null)
  assert.equal(sanitizeSearchQuery('y'), null)
})

test('rejects rather than truncates an over-long query', () => {
  assert.equal(sanitizeSearchQuery('a'.repeat(101)), null)
  assert.equal(sanitizeSearchQuery('b'.repeat(31)), 'b'.repeat(31))
})

test('rejects an email address', () => {
  assert.equal(sanitizeSearchQuery('becca@example.com'), null)
})

test('rejects a phone number, including separated digits', () => {
  assert.equal(sanitizeSearchQuery('07700 900123'), null)
  assert.equal(sanitizeSearchQuery('+44 (0) 7700 900123'), null)
})

test('rejects a key and value pair', () => {
  assert.equal(sanitizeSearchQuery('password: hunter2'), null)
  assert.equal(sanitizeSearchQuery('API_KEY=abc123'), null)
})

test('rejects an authorization header', () => {
  assert.equal(sanitizeSearchQuery('bearer abc123def'), null)
})

test('rejects credentials inside a URL', () => {
  assert.equal(sanitizeSearchQuery('https://user:pw@example.com/x'), null)
})

test('rejects a JWT', () => {
  assert.equal(sanitizeSearchQuery('eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'), null)
})

test('rejects provider key prefixes, including underscore forms', () => {
  assert.equal(sanitizeSearchQuery('sk_live_abcd1234efgh'), null)
  assert.equal(sanitizeSearchQuery('ghp_abcd1234efgh5678'), null)
  assert.equal(sanitizeSearchQuery('AKIAIOSFODNN7EXAMPLE'), null)
})

test('rejects a long high-entropy string', () => {
  assert.equal(sanitizeSearchQuery('dGhpcyBpcyBhIHZlcnkgbG9uZyBiYXNlNjQgc3RyaW5n'), null)
})
