import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

if (existsSync('.env')) {
  console.log('Keeping your existing .env. Check MONGODB_URI and JWT_SECRET there.');
} else {
  const example = readFileSync('.env.example', 'utf8');
  writeFileSync('.env', example.replace('replace_with_a_random_secret_at_least_32_characters',
    randomBytes(48).toString('hex')), { flag: 'wx', mode: 0o600 });
  console.log('Created .env with a random JWT key. Set MONGODB_URI if needed.');
}
