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
import { Project } from './project.entity.js';

export enum StatusCategory {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  DONE = 'DONE',
}

@Entity('statuses')
@Index('idx_statuses_project_position', ['project_id', 'position'])
@Check('chk_statuses_wip_limit_positive', '"wip_limit" IS NULL OR "wip_limit" >= 1')
export class Status {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  project_id: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project: Relation<Project>;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({
    type: 'enum',
    enum: StatusCategory,
    default: StatusCategory.TODO,
  })
  category: StatusCategory;

  @Column({ type: 'varchar', length: 50, default: '#94a3b8' })
  color: string;

  @Column({ type: 'integer', default: 1000 })
  position: number;

  @Column({ type: 'boolean', default: false })
  is_default: boolean;

  @Column({ name: 'wip_limit', type: 'integer', nullable: true })
  wipLimit: number | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  created_at: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updated_at: Date;
}
