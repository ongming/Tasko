import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
  Check,
  type Relation,
} from 'typeorm';
import { Project } from '../../projects/entities/project.entity.js';

export enum SprintStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
}

@Entity('sprints')
@Index('idx_sprints_project_status', ['project_id', 'status'])
@Index('uq_sprints_one_active_per_project', ['project_id'], {
  unique: true,
  where: `"status" = 'ACTIVE'`,
})
@Check(
  'chk_sprints_date_range',
  '"end_date" IS NULL OR "start_date" IS NULL OR "end_date" >= "start_date"',
)
export class Sprint {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  project_id: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project: Relation<Project>;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'text', nullable: true })
  goal: string | null;

  @Column({
    type: 'enum',
    enum: SprintStatus,
    default: SprintStatus.PLANNED,
  })
  status: SprintStatus;

  @Column({ type: 'timestamp with time zone', nullable: true })
  start_date: Date | null;

  @Column({ type: 'timestamp with time zone', nullable: true })
  end_date: Date | null;

  @Column({ type: 'integer', default: 1000 })
  position: number;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
