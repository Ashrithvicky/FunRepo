import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const routesDir = join(root, 'apps', 'api', 'routes');

// Routes are registered as api.<method>('<literal path>', ...); a path array or template literal is also expanded.
const registration = /\bapi\.(get|post|put|delete|patch)\(\s*(\[[^\]]*\]|'[^']*'|"[^"]*"|`[^`]*`)/g;
const stringLiteral = /'([^']*)'|"([^"]*)"|`([^`]*)`/g;

function registeredRoutes(): string[] {
  const routes = new Set<string>();
  const files = readdirSync(routesDir).filter((name) => name.endsWith('.routes.ts'));
  for (const file of files) {
    const source = readFileSync(join(routesDir, file), 'utf8');
    for (const match of source.matchAll(registration)) {
      const method = match[1].toUpperCase();
      for (const literal of match[2].matchAll(stringLiteral)) {
        const path = literal[1] ?? literal[2] ?? literal[3];
        routes.add(`${method} ${path}`);
      }
    }
  }
  return [...routes].sort();
}

function documentedRoutes(markdown: string): string[] {
  const headings = new Set<string>();
  for (const match of markdown.matchAll(/^#{2,4}\s+(GET|POST|PUT|DELETE|PATCH)\s+(\S+)\s*$/gm)) {
    headings.add(`${match[1]} ${match[2]}`);
  }
  return [...headings].sort();
}

describe('API.md stays in sync with the registered routes', () => {
  const markdown = readFileSync(join(root, 'API.md'), 'utf8');
  const routes = registeredRoutes();
  const documented = documentedRoutes(markdown);

  it('finds the route registrations', () => {
    expect(routes.length).toBeGreaterThan(0);
  });

  it('documents every registered route as a "### METHOD /path" heading', () => {
    const missing = routes.filter((route) => !documented.includes(route));
    expect(missing, `Routes missing from API.md:\n${missing.join('\n')}`).toEqual([]);
  });

  it('has no heading for a route that is not registered', () => {
    const stale = documented.filter((route) => !routes.includes(route));
    expect(stale, `Stale API.md headings:\n${stale.join('\n')}`).toEqual([]);
  });
});
