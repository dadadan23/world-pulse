# Contributing to World Pulse

Thanks for your interest in contributing! 🎸

## Getting Started

1. **Fork the repository**
2. **Clone your fork:**
   ```bash
   git clone https://github.com/YOUR-USERNAME/world-pulse.git
   cd world-pulse
   ```
3. **Install dependencies:**
   ```bash
   npm install
   ```
4. **Create a branch:**
   ```bash
   git checkout -b feat/my-feature
   ```

## Development Workflow

### Running Locally

```bash
# Start dev server (backend + frontend)
npm run dev

# Or run Electron app
npm run dev:electron
```

### Code Style

We use ESLint and Prettier for code formatting:

```bash
# Check linting
npm run lint

# Auto-fix issues
npm run lint:fix

# Format all files
npm run format
```

**Pre-commit hooks will auto-format your code.**

### Commit Convention

We follow [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: add new feature
fix: resolve bug
docs: update documentation
style: code formatting
refactor: code restructuring
test: add tests
chore: maintenance tasks
```

Examples:
```
feat: add wildfire layer
fix: resolve timezone bug in ticker
docs: update API documentation
test: add coverage for earthquake collector
```

**Commits are validated on commit via commitlint.**

### Testing

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# Coverage report
npm run test:coverage

# E2E tests
npm run test:e2e
```

**New code needs tests.** The coverage run fails below 80%.

### Type Checking

```bash
npm run typecheck
```

TypeScript strict mode is enforced.

## Pull Request Process

1. **Pick or create an issue**, then branch from `main`
2. **Make your changes** following code style
3. **Add tests** for new functionality
4. **Update documentation** if needed
5. **Open a draft PR** to `main`, with a `Closes #N` line for each issue. A check fails without one
6. **Ensure CI passes.** It runs on drafts too:
   - Linting
   - Type checking
   - Tests
   - End-to-end tests
   - Security scan
7. **Mark the PR ready for review** once it is done and every check is green. If more work is needed, turn it back into a draft
8. **Address review feedback**

### PR Checklist

- [ ] Code follows style guidelines
- [ ] Tests added/updated
- [ ] Documentation updated, and `CHANGELOG.md` under Unreleased for anything a user can notice
- [ ] Commit messages follow convention
- [ ] CI passes
- [ ] No new security vulnerabilities

## Adding New Data Collectors

Follow the [extension authoring guide](./docs/extensions/AUTHORING_GUIDE.md). In short: extend `BaseCollector` in `src/server/collectors/`, register it with a manifest in `src/server/index.ts`, put the test next to the file, and declare any required key in the manifest and `.env.example`.

Changes to `src/shared/` or `src/server/` need an architect review.

## Architecture Guidelines

- **Keep collectors isolated** - each should fail gracefully
- **Validate external data** - never trust API responses
- **Use TypeScript interfaces** - define types for all data shapes
- **Test in isolation** - mock external APIs in tests
- **Throw from `fetch()` on failure** - `BaseCollector` handles backoff, disabling and recovery

## Questions?

Open a discussion or reach out in Issues.

## Code of Conduct

Be respectful. Collaborate constructively. Help others learn.

---

Happy coding! 🌍
