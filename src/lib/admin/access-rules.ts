import { highestRank, isPrimaryAdministrator } from '@/lib/permissions'

/**
 * The rules that stop a shop from locking itself out of its own panel.
 *
 * These are not permission checks. A permission check answers «may this person
 * do it?»; these answer «if they do it, can anyone undo it?». The panel has
 * already shipped one class of bug where the answer was no — a second
 * administrator demoting the first, leaving nobody who could restore them —
 * so the rules live here, in one place, rather than being re-derived at each
 * call site with slightly different thresholds.
 *
 * Three of them, and the asymmetry between the first two is the point:
 *
 * - **The primary owner is immutable.** `InstallationState.primaryOwnerId` is
 *   the account the install wizard created. It cannot be demoted, banned or
 *   deleted, by anyone, including itself. If it could, the shop's ownership
 *   would be a thing that can be taken, and an attacker with one session would
 *   only have to take it once.
 * - **The last owner is protected.** Even a non-primary owner cannot be removed
 *   if doing so would leave no account that can reach `settings`. One owner may
 *   demote another; the last one may not be demoted by anyone but themselves
 *   handing over first.
 * - **You cannot act on yourself for access changes.** The route's own guard;
 *   restated here because the last-owner rule alone would permit it.
 */

/** What the caller is trying to do to the target. */
export type AccessChange = 'demote' | 'ban' | 'delete'

export interface AccessSubject {
   /** The `User.id` being changed. */
   userId: string
   /** Role ids held before the change. */
   roleIds: readonly string[]
   /** Role ids that will remain after it, for a demotion. */
   nextRoleIds?: readonly string[]
   /** `InstallationState.primaryOwnerId`, if the wizard has run. */
   primaryOwnerId: string | null
   /** How many *other* accounts can still reach `settings` after the change. */
   otherOwnersAfter: number
}

export type AccessRefusal =
   | 'PRIMARY_OWNER_IMMUTABLE'
   | 'LAST_OWNER'
   | 'SELF_ACCESS_CHANGE'

/**
 * The refusal, or `null` when the change is allowed.
 *
 * Reads in the order the operator would: first «is this the account that owns
 * the shop?», then «would this leave nobody in charge?», then «is this you?».
 * The order matters only for which message is shown; all three refuse.
 */
export function accessRefusal(
   subject: AccessSubject,
   change: AccessChange,
   actorId: string
): AccessRefusal | null {
   if (subject.primaryOwnerId && subject.userId === subject.primaryOwnerId) {
      return 'PRIMARY_OWNER_IMMUTABLE'
   }

   /* Whether this change removes the account from the owner class at all. A
      ban and a delete always do; a demotion only when the remaining roles no
      longer reach `settings`. */
   const losesOwnership =
      change !== 'demote' ||
      !isPrimaryAdministrator(subject.nextRoleIds ?? [])
   const wasOwner = isPrimaryAdministrator(subject.roleIds)

   if (wasOwner && losesOwnership && subject.otherOwnersAfter === 0) {
      return 'LAST_OWNER'
   }

   if (subject.userId === actorId) return 'SELF_ACCESS_CHANGE'

   return null
}

/**
 * Whether a set of roles ranks strictly above the actor's own.
 *
 * Equality is *allowed*: an owner handing `owner` to a second account is how a
 * shop gets a second owner, and the last-owner rule already stops the dangerous
 * direction. What equality must not allow is `admin` minting another `admin` —
 * which is why the assignment routes check ownership separately
 * (`isPrimaryAdministrator`) rather than relying on rank alone.
 *
 * Rank is a property of the role, and `highestRank` takes the maximum, so
 * holding a small role beside a large one grants the large one's reach rather
 * than the small one's.
 */
export function exceedsAuthority(
   requestedRoleIds: readonly string[],
   actorRoleIds: readonly string[]
): boolean {
   return highestRank(requestedRoleIds) > highestRank(actorRoleIds)
}
