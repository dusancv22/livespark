# LiveSpark Agent Notes

## Scope
Applies to the whole repo unless a deeper `AGENTS.md` overrides it.

## Key constraints
- Widget code (`apps/widget`) must use Preact and stay under 50KB compressed.
- Dashboard code (`apps/dashboard`) uses React + shadcn/ui.
- TypeScript is strict; follow existing naming patterns (PascalCase components, `use*` hooks).
- Never expose Supabase `service_role` keys in client code; ensure RLS on new tables.

## Preferred workflow
- Use pnpm workspace scripts (`pnpm dev`, `pnpm build:widget`, `pnpm test`).
- For widget changes, run the bundle size check when feasible.

## References
- `CLAUDE.md` for deeper context and constraints.
- `docs/INDEX.md` for documentation entry points.
- `docs/planning/PLANNING.md` for detailed specs and feature scope.
- `docs/planning/PROJECT_PLAN.md` for architecture and roadmap.
- `docs/database/setup/supabase-backend.md` for backend and RLS details.

## Recommended reading order
1. `README.md` - overview
2. `docs/planning/PLANNING.md` - specs and features
3. `docs/planning/PROJECT_PLAN.md` - architecture and roadmap
4. `docs/database/setup/supabase-backend.md` - backend + RLS
5. `CLAUDE.md` - development conventions and constraints
