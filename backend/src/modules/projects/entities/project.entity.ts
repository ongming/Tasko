import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Check,
  type Relation,
} from 'typeorm';
import { User } from '../../auth/entities/user.entity.js';
import { Workspace } from '../../workspaces/entities/workspace.entity.js';

export enum ProjectMethodology {
  SCRUM = 'SCRUM',
  KANBAN = 'KANBAN',
  SCRUMBAN = 'SCRUMBAN',
}

@Entity('projects')
@Index('uq_projects_ws_key_active', ['workspace_id', 'key'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index('idx_projects_owner_id', ['owner_id'])
@Check(
  'chk_projects_date_range',
  '"end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"',
)
export class Project {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 10 })
  key: string;

  @Column({ type: 'varchar', length: 50, default: 'bg-indigo-600' })
  color: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: ProjectMethodology,
    default: ProjectMethodology.KANBAN,
  })
  methodology: ProjectMethodology;

  @Column({ name: 'start_date', type: 'timestamp with time zone', nullable: true })
  startDate: Date | null;

  @Column({ name: 'end_date', type: 'timestamp with time zone', nullable: true })
  endDate: Date | null;

  @Column({ type: 'jsonb', default: () => "'{}'" })
  settings: Record<string, any>;

  @Column({
    name: 'task_sequence',
    type: 'bigint',
    default: 0,
    transformer: {
      to: (value?: number | string) => value ?? 0,
      from: (value?: string | number | null) => Number(value ?? 0),
    },
  })
  task_sequence: number;

  @Column({ type: 'uuid' })
  workspace_id: string;

  @ManyToOne(() => Workspace, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'workspace_id' })
  workspace: Relation<Workspace>;

  @Column({ type: 'uuid' })
  owner_id: string;

  @ManyToOne(() => User, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'owner_id' })
  owner: Relation<User>;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;

  @DeleteDateColumn({ type: 'timestamp with time zone', nullable: true })
  deleted_at: Date | null;
}
