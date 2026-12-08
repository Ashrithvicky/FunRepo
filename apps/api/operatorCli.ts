import { randomBytes } from 'node:crypto';
import { hashPassword } from './auth.ts';
import { db, initDb } from './db.ts';
import { createOperator } from './operators.ts';

// Usage: npm run operator:create -- operator@example.com "Operator Name"
// Run on the server with the production environment; prints a one-time password.
const [email, ...nameParts] = process.argv.slice(2);
const name = nameParts.join(' ').trim();
if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !name) {
  console.error('Usage: npm run operator:create -- <email> "<name>"');
  process.exit(1);
}

initDb();
const password = `${randomBytes(12).toString('base64url')}A1!`;
if (!createOperator(db, { name, email, passwordHash: hashPassword(password) })) {
  console.error('An operator with that email already exists. No changes were made.');
  process.exit(1);
}
console.log(`Operator created: ${email.toLowerCase()}\nOne-time password (store it securely, it is not shown again): ${password}`);
