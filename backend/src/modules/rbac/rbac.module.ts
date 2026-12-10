import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Role } from './entities/role.entity.js';
import { Permission } from './entities/permission.entity.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { RbacSeederService } from './rbac-seeder.service.js';
import { RbacController } from './rbac.controller.js';
import { ProjectAccessResolver } from './project-access-resolver.service.js';
import { Project } from '../projects/entities/project.entity.js';
import { ProjectMember } from '../projects/entities/project-member.entity.js';
import { Workspace } from '../workspaces/entities/workspace.entity.js';
import { WorkspaceMember } from '../workspaces/entities/workspace-member.entity.js';
import { Sprint } from '../sprints/entities/sprint.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { User } from '../auth/entities/user.entity.js';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      Permission,
      RolePermission,
      Project,
      ProjectMember,
      Workspace,
      WorkspaceMember,
      Sprint,
      Task,
      User,
    ]),
  ],
  controllers: [RbacController],
  providers: [RbacSeederService, ProjectAccessResolver],
  exports: [RbacSeederService, ProjectAccessResolver, TypeOrmModule],
})
export class RbacModule {}
