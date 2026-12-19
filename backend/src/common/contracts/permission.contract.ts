/**
 * Neutral authorization vocabulary owned by common/.
 *
 * Business modules may narrow this to their own permission key union; common/
 * never imports a module-owned catalog.
 */
export type PermissionKey = string;
