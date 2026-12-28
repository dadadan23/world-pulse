## [WARN] PR Checklist - Required Before Merge

> Open this PR as a **draft**. Mark it ready for review only when it is built, tested and every check is green.

### Issue Reference
- [ ] This PR closes #_____ (must reference a GitHub Issue)
- [ ] Issue was created **BEFORE** work began (not retroactively)
- [ ] Issue Status was updated in GitHub Projects when claimed

### Code Quality
- [ ] All tests pass locally
- [ ] Code coverage 80%
- [ ] No compiler warnings or linter errors
- [ ] XML docs added for all public APIs
- [ ] Code follows repository style guidelines

### Testing
- [ ] Unit tests added/updated (70% of coverage)
- [ ] Integration tests added/updated (20% of coverage)
- [ ] E2E tests added/updated if UI changes (10% of coverage)
- [ ] All test scenarios documented

### Security
- [ ] No secrets/credentials in code
- [ ] Input validation implemented
- [ ] SQL queries parameterized (no concatenation)
- [ ] Dependencies scanned for vulnerabilities

### Globe / visual effects (skip if not applicable; see .agentx/knowledge/instructions/performance.md)
- [ ] Probe draw-call and triangle counts before and after at 50 markers, within the ceilings
- [ ] Full and Lite behaviour and degrade-ladder level stated
- [ ] No `setState` or store `set` inside `useFrame`
- [ ] Reduced motion honoured; severity not conveyed by colour alone

### Documentation
- [ ] README updated if needed
- [ ] API documentation updated
- [ ] CHANGELOG.md updated
- [ ] Comments explain "why" not "what"

### Deployment
- [ ] Configuration changes documented
- [ ] Database migrations tested
- [ ] Rollback strategy documented
- [ ] Monitoring/alerts configured

---

## Description
<!-- Clear description of what this PR does -->

## Changes
<!-- List of specific changes made -->
- 
- 

## Testing
<!-- How was this tested? -->

## Screenshots
<!-- If UI changes, include before/after screenshots -->

## Related Documentation
<!-- Link to ADR, Tech Spec, PRD if applicable -->
- ADR: docs/adr/ADR-#.md
- Spec: docs/specs/SPEC-#.md
- PRD: docs/prd/PRD-#.md

## Deployment Notes
<!-- Anything special needed for deployment? -->

---

**By marking this PR ready for review, I confirm:**
- This work was done after creating and claiming a GitHub Issue
- All checklist items above are complete
- I've reviewed my own code
- Every check is green and no work remains
