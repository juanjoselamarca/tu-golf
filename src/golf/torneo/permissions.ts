/**
 * Tournament permissions: the TS mirror of the `tournament_permission` enum. Which role holds which permission lives
 * only in the database (`tournament_roles`); checks ask for a permission, never for a role.
 * Canary: src/__tests__/canary-tournament-permissions.test.ts keeps this list equal to the enum.
 */

export const TOURNAMENT_PERMISSIONS = [
  'tournament.view',
  'tournament.edit',
  'tournament.delete',
  'players.manage',
  'groups.manage',
  'play.run',
  'members.manage',
] as const

export type TournamentPermission = (typeof TOURNAMENT_PERMISSIONS)[number]

/** The role a draft collaborator or an invited co-organizer gets. Its permissions live in `tournament_roles`. */
export const TOURNAMENT_ADMIN_ROLE = 'admin'

/** Admins per tournament or draft, counting the owner. */
export const MAX_TOURNAMENT_ADMINS = 4
