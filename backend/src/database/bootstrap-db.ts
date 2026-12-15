import 'reflect-metadata';
import AppDataSource from './data-source.js';
import { Role } from '../modules/rbac/entities/role.entity.js';
import { Permission } from '../modules/rbac/entities/permission.entity.js';
import { RolePermission } from '../modules/rbac/entities/role-permission.entity.js';
import { RbacSeederService } from '../modules/rbac/rbac-seeder.service.js';

async function bootstrapDatabase(): Promise<void> {
  await AppDataSource.initialize();

  try {
    const [{ exists }] = await AppDataSource.query(
      `SELECT to_regclass('public.users') IS NOT NULL AS "exists"`,
    );

    if (!exists) {
      console.log('⏳ Phát hiện database trống — đang khởi tạo toàn bộ bảng từ entities...');
      await AppDataSource.synchronize(false);
      console.log('✅ Đã tạo xong toàn bộ bảng cơ sở dữ liệu.');
    } else {
      console.log('ℹ️  Bảng đã tồn tại — bỏ qua bước synchronize.');
    }

    console.log('⏳ Đang chạy TypeORM migrations...');
    const applied = await AppDataSource.runMigrations();
    console.log(
      applied.length > 0
        ? `✅ Đã áp dụng ${applied.length} migration: ${applied.map((m) => m.name).join(', ')}`
        : 'ℹ️  Không có migration mới nào cần chạy.',
    );

    console.log('⏳ Đang seed 10 quyền & 5 vai trò RBAC...');
    const seeder = new RbacSeederService(
      AppDataSource.getRepository(Role),
      AppDataSource.getRepository(Permission),
      AppDataSource.getRepository(RolePermission),
    );
    await seeder.seed();

    const tables: Array<{ table_name: string }> = await AppDataSource.query(`
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name ASC
    `);
    const [permCount] = await AppDataSource.query(`SELECT COUNT(*)::int AS count FROM permissions`);
    const [roleCount] = await AppDataSource.query(`SELECT COUNT(*)::int AS count FROM roles`);
    const [rpCount] = await AppDataSource.query(`SELECT COUNT(*)::int AS count FROM role_permissions`);
    const [migCount] = await AppDataSource.query(`SELECT COUNT(*)::int AS count FROM migrations`);

    console.log(`\n🎉 Khởi tạo database thành công!`);
    console.log(`   • Tổng số bảng (${tables.length}): ${tables.map((t) => t.table_name).join(', ')}`);
    console.log(`   • Migrations đã ghi nhận: ${migCount.count}`);
    console.log(`   • RBAC: ${permCount.count} permissions, ${roleCount.count} roles, ${rpCount.count} role_permissions`);
  } finally {
    await AppDataSource.destroy();
  }
}

bootstrapDatabase().catch((error) => {
  console.error('❌ Khởi tạo database thất bại:', error);
  process.exit(1);
});
