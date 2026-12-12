import { expect, it } from 'vitest';

// Every source file as text, keyed like "../../pages/PublicFormPage.tsx".
const sources = import.meta.glob<string>(['../../**/*.{ts,tsx}', '!../../__tests__/**'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** "../../pages/X.tsx" + "../hooks/y" gives "../../hooks/y.ts", if that file exists. */
const resolveImport = (from: string, specifier: string): string | null => {
  const parts = from.split('/').slice(0, -1);
  for (const part of specifier.split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.') parts.push(part);
  }
  const base = parts.join('/');
  return [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((path) => path in sources) ?? null;
};

/** Every module and package the file loads, followed through relative imports. */
const collectImports = (entry: string) => {
  const files = new Set<string>();
  const packages = new Set<string>();
  const visit = (file: string) => {
    if (files.has(file)) return;
    files.add(file);
    for (const [, specifier = ''] of (sources[file] ?? '').matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)) {
      if (!specifier.startsWith('.')) packages.add(specifier);
      else {
        const target = resolveImport(file, specifier);
        if (target) visit(target);
      }
    }
  };
  visit(entry);
  return { files: [...files], packages: [...packages] };
};

it('the public page loads no dashboard, chart or login code', () => {
  const { files, packages } = collectImports('../../pages/PublicFormPage.tsx');
  expect(files).toContain('../../components/forms/QuestionField.tsx');
  expect(packages).not.toContain('recharts');
  for (const file of files) {
    expect(file).not.toMatch(
      /context\/AuthContext|hooks\/useAuth|components\/(layout\/AppLayout|auth|analytics|dashboard|qr|responses)\//,
    );
    expect(file).not.toMatch(/services\/(formService|responseService|analyticsService|qrCodeService)/);
  }
});
