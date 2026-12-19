import { ForbiddenException, Injectable } from '@nestjs/common';
import { ProjectRole, ProjectStatus } from '@prisma/client';

export type ProjectAction =
  | 'project.read'
  | 'project.update'
  | 'project.delete'
  | 'task.create'
  | 'task.update'
  | 'task.delete'
  | 'comment.create'
  | 'comment.update'
  | 'comment.delete'
  | 'attachment.create'
  | 'attachment.delete';

const EDIT_ROLES: readonly ProjectRole[] = [ProjectRole.owner, ProjectRole.manager];
const WRITE_ROLES: readonly ProjectRole[] = [
  ProjectRole.owner,
  ProjectRole.manager,
  ProjectRole.contributor,
];

/**
 * Single source of truth for project-level authorization. Global RBAC is
 * evaluated separately by PermissionsGuard; this policy only answers what a
 * project member may do with a specific project resource.
 */
@Injectable()
export class ProjectPolicyService {
  assertMember(role: ProjectRole | undefined): void {
    if (!role) throw new ForbiddenException('You are not a member of this project');
  }

  assertActive(active: boolean): void {
    if (!active) throw new ForbiddenException('Your account cannot access projects');
  }

  assertWritable(status: ProjectStatus, role: ProjectRole): void {
    if (status === ProjectStatus.archived && role !== ProjectRole.owner) {
      throw new ForbiddenException('This project is archived and is read-only');
    }
  }

  assertCanUpdateProject(role: ProjectRole, status: ProjectStatus): void {
    if (!EDIT_ROLES.includes(role)) throw new ForbiddenException('Project update is not allowed');
    this.assertWritable(status, role);
  }

  assertCanDeleteProject(role: ProjectRole, status: ProjectStatus): void {
    if (!EDIT_ROLES.includes(role)) throw new ForbiddenException('Project deletion is not allowed');
    this.assertWritable(status, role);
  }

  assertCanAddMember(role: ProjectRole, targetRole: ProjectRole): void {
    if (!EDIT_ROLES.includes(role)) throw new ForbiddenException('Adding members is not allowed');
    if (targetRole === ProjectRole.owner || targetRole === ProjectRole.manager) {
      if (role !== ProjectRole.owner) {
        throw new ForbiddenException('Only owners can add managers or owners');
      }
    }
  }

  assertCanChangeMemberRole(role: ProjectRole): void {
    if (role !== ProjectRole.owner) {
      throw new ForbiddenException('Only project owners can change member roles');
    }
  }

  assertCanRemoveMember(role: ProjectRole, targetRole: ProjectRole, remainingOwners: number): void {
    if (!EDIT_ROLES.includes(role)) throw new ForbiddenException('Removing members is not allowed');
    if (targetRole !== ProjectRole.contributor && targetRole !== ProjectRole.viewer) {
      if (role !== ProjectRole.owner) {
        throw new ForbiddenException('Only owners can remove managers or owners');
      }
    }
    if (targetRole === ProjectRole.owner && remainingOwners <= 1) {
      throw new ForbiddenException('A project must retain at least one owner');
    }
  }

  assertLastOwnerPreserved(
    currentRole: ProjectRole,
    nextRole: ProjectRole,
    ownerCount: number,
  ): void {
    if (currentRole === ProjectRole.owner && nextRole !== ProjectRole.owner && ownerCount <= 1) {
      throw new ForbiddenException('A project must retain at least one owner');
    }
  }

  can(role: ProjectRole, action: ProjectAction): boolean {
    switch (action) {
      case 'project.read':
        return true;
      case 'project.update':
      case 'project.delete':
        return EDIT_ROLES.includes(role);
      case 'task.create':
      case 'task.update':
      case 'comment.create':
      case 'comment.update':
      case 'attachment.create':
        return WRITE_ROLES.includes(role);
      case 'task.delete':
      case 'comment.delete':
      case 'attachment.delete':
        return true;
      default:
        return false;
    }
  }

  assertCan(role: ProjectRole, action: ProjectAction): void {
    if (!this.can(role, action)) throw new ForbiddenException(`${action} is not allowed`);
  }

  assertCanEditTask(role: ProjectRole, status: ProjectStatus, _isCreator: boolean): void {
    this.assertCan(role, 'task.update');
    this.assertWritable(status, role);
  }

  assertCanDeleteTask(role: ProjectRole, status: ProjectStatus, isCreator: boolean): void {
    this.assertWritable(status, role);
    if (isCreator && role === ProjectRole.contributor) return;
    if (!EDIT_ROLES.includes(role)) throw new ForbiddenException('Task deletion is not allowed');
  }

  assertCanEditComment(
    role: ProjectRole,
    status: ProjectStatus,
    isAuthor: boolean,
    withinWindow: boolean,
  ): void {
    if (!isAuthor || !withinWindow) throw new ForbiddenException('Comment edit window has expired');
    this.assertCan(role, 'comment.update');
    this.assertWritable(status, role);
  }

  assertCanDeleteComment(
    role: ProjectRole,
    status: ProjectStatus,
    isAuthor: boolean,
    withinWindow: boolean,
  ): void {
    if (!(isAuthor && withinWindow) && !EDIT_ROLES.includes(role)) {
      throw new ForbiddenException('Comment deletion is not allowed');
    }
    this.assertWritable(status, role);
  }

  assertCanDeleteAttachment(role: ProjectRole, status: ProjectStatus, isUploader: boolean): void {
    if (!isUploader && !EDIT_ROLES.includes(role)) {
      throw new ForbiddenException('Attachment deletion is not allowed');
    }
    this.assertWritable(status, role);
  }
}
