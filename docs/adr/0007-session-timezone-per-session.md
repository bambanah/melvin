# Each Session carries its own timezone

## Status

accepted

## Context

Sessions were stored as a date plus wall-clock start and end times with no timezone. The native mobile app stamps the moment of each tap, so Session times need to be real instants, and turning an instant back into the date and times a Provider saw needs a timezone. The only conversion that needs one is Promotion, which turns a Session into an Activity.

## Decision

A Session stores its start and end as instants together with the IANA timezone of the device at the Session's start. Its date and wall-clock times always derive from those in its own timezone. Activities keep a plain date and wall-clock times, derived at Promotion, so weeknight and weekend rate boundaries need no timezone. There is no Provider-level timezone.

We chose this over a single timezone on the Provider, which goes wrong when the Provider moves and for work across a state border (for example Albury and Wodonga), because every Session would be converted with the Provider's offset rather than the offset where the work happened.

## Consequences

- "Sessions never cross midnight" means midnight where the Provider was working, and the 23:59 auto-close happens in the Session's own timezone.
- A day's Sessions for Promotion are those whose date in their own timezone matches, so the query pads the UTC day and filters per Session.
- Sessions captured before this change, and Log ops still queued in the old wall-clock shape, are read as `Australia/Brisbane`. Log mutation inputs only change additively, because a device may replay queued mutations against a newer server.
