import { expect, it } from 'vitest';
import { HasuraRequestError, isUniqueViolation } from '../hasura.js';

const error = (message: string) =>
  new HasuraRequestError(message, [{ message, extensions: { code: 'constraint-violation' } }]);

it('recognises the unique violation Hasura reports, but not a foreign key one', () => {
  expect(isUniqueViolation(error('Uniqueness violation. duplicate key value violates unique constraint "x"'))).toBe(true);
  expect(isUniqueViolation(error('Foreign key violation. insert or update on table "x"'))).toBe(false);
});
