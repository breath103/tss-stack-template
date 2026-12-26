# Daily export limit per plan

Issue #123.

## Goal

Cap how many exports each team can run per day.

## Requirements

1. An admin can set a daily limit on a plan, or leave it empty for no limit.
2. Each team on the plan gets that limit for itself. It is not shared between them.
3. A user can see today's count and the limit next to the Export button.
4. A team at its limit can't start a new export until the next day. A running export finishes.
5. An admin can reset one team's count for today.

## Design

**1. The limit is a column on the plan.**

```sql
ALTER TABLE plans ADD COLUMN daily_export_limit integer; -- null = no limit
```

**2. Today's count is computed from `exports`.** Every export already has a row there, so there is no
counter to keep: at midnight UTC the count starts from zero.

```sql
SELECT count(*) FROM exports
WHERE team_id = $1
  AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC')
```

A reset doesn't delete rows. It stores when it happened, and the count starts from midnight or the reset,
whichever is later.

```sql
ALTER TABLE teams ADD COLUMN export_count_reset_at timestamp; -- null = never
```

**3. One class owns the rule.**

```ts
class DailyExportLimitService {
  getUsage(teamId)     // the daily_export_usages entity, see 5
  isReached(teamId)    // count >= limit
  recorded(teamId)     // after an export starts: publish the entity
  reset(teamId)        // set export_count_reset_at, publish the entity
}
```

**4. It is called in two places.**

```
start export  ──> isReached ──> 409, nothing saved
export saved  ──> recorded
```

**5. The frontend sees one entity, `daily_export_usages`.** It lives in the entity repository like `exports`
does, but has no table: the backend computes it from `exports` and the plan.

```ts
// one per team, id = team_id; the backend alone decides `reached`
{ team_id, count, limit: { max, reached } | null, resets_at }
```

| When | How the entity gets there |
|---|---|
| The export page opens | `GET /api/teams/:teamId/daily-export-usage` |
| An export starts, or the count is reset | `entity_update` to the team's members |
| `resets_at` passes | the page calls the GET again |

```
Plan editor   [x] Limit daily exports   Per team  [ 20 ]
Export page   [Export]  3 of 20 today
Team page     Exports today  20 of 20  [Reset]
```

## Rollout

Both columns are nullable and unused by today's code: migrate production before land.
