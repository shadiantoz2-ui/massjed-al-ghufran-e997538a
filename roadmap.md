# Admin assistant
- [ ] Add admin-only saved single conversation and read-only student statistics.
- [ ] Add streaming Arabic chat and New conversation reset.
- [ ] Verify permissions, exact date-range counts, persistence, and mobile layout.

# Database optimization
- [x] Measure recorded run credits and database load; inspect queries, indexes and table sizes.
- [x] Fix the biggest database cost drivers (indexes / query patterns) and verify.

# Faster student data loading
- [x] Measure Cloud health, query timings and index coverage.
- [x] Bundle student reads without widening access or changing data freshness.
- [x] Compare request counts and verify public and staff pages.
