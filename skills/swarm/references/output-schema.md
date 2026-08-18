# Severity Rubric

Used by the synthesizer to normalize severity across all five agent categories so
ratings mean the same thing regardless of which agent produced them.

## Critical
Exploitable now, or actively broken, with serious real-world consequence:
- Remote-exploitable security vulnerability (injection, broken auth on
  data-mutating endpoints, exposed secrets in a public repo)
- Data loss or corruption risk in normal operation
- Production-breaking bug with no workaround

## High
Not actively exploited/broken but a clear, credible path to serious impact:
- Security gap that requires a specific but plausible precondition to exploit
- Performance issue causing measurable user-facing degradation (multi-second
  latency, timeouts under normal load)
- Missing tests on a critical path (payments, auth, destructive operations)
- Architecture problem actively causing bugs (e.g. a circular dependency that's
  already caused an incident)

## Medium
Real problem, contained blast radius, no immediate exploit/user impact:
- Security best-practice gap without a clear exploit path (e.g. verbose error
  messages, missing rate limiting on a non-sensitive endpoint)
- Performance issue affecting an infrequently-used path
- Coverage gaps on non-critical code
- Architectural inconsistency that slows development but doesn't cause bugs

## Low
Cleanup / hygiene, no functional risk:
- Dead code, unused dependencies, commented-out blocks
- Style/consistency issues with a concrete but minor maintainability cost
- Speculative or low-confidence findings (mark low if the agent wasn't fully sure)

## Tie-breaking

When a finding sits between two tiers, prefer the lower tier unless there's a
concrete, nameable consequence that justifies the higher one — the goal is signal,
not alarm. A list where everything is "critical" is as useless as no prioritization
at all.