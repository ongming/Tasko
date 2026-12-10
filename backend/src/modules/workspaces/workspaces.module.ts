import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Workspace } from './entities/workspace.entity.js';
import { WorkspaceMember } from './entities/workspace-member.entity.js';
import { User } from '../auth/entities/user.entity.js';
import { Role } from '../rbac/entities/role.entity.js';
import { Project } from '../projects/entities/project.entity.js';
import { Status } from '../projects/entities/status.entity.js';
import { Sprint } from '../sprints/entities/sprint.entity.js';
import { Task } from '../tasks/entities/task.entity.js';
import { WorkspacesController } from './workspaces.controller.js';
import { WorkspacesService } from './workspaces.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Workspace, WorkspaceMember, User, Role, Project, Status, Sprint, Task]),
  ],
  controllers: [WorkspacesController],
  providers: [WorkspacesService],
  exports: [WorkspacesService],
})
export class WorkspacesModule {}
