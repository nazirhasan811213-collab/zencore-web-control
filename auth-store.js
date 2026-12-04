const Access=require('./account-access');
const { OWNER_EMAIL, systemRole } = require('./system-owner');
const { ROLES, assertEditableAccount, assertIbCode } = require('./owner-account-roles');
const crypto = require('crypto');
const { Pool } = require('pg');
const { guardPool } = require('./database-recovery');

const DEFAULT_IB_CODE = 'nazir';
const DEFAULT_IB_NAME = 'Nazir (Admin)';
const DEFAULT_IB_ID = '00000000-0000-4000-8000-000000000001';
const USER_ROLES = Object.freeze(ROLES);

function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.display_name,
    email: row.email,
    role: row.role || 'client',
    status: row.status==='active'&&Access.expired(row)?'expired':row.status,
    ...Access.fields(row),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    ibCode: row.ib_code || null,
    ibName: row.ib_name || null,
    ibPartnerAccess: row.role === 'admin' && row.ib_partner_access === true
  };
}

function publicReferrer(row, requestedCode = '') {
  if (!row) return null;
  return {
    id: row.id,
    code: row.code,
    displayName: row.display_name,
    userId: row.user_id || null,
    active: row.active === true,
    clientCount: Number(row.client_count || 0),
    fallback: !!requestedCode && requestedCode !== row.code
  };
}

function adminReferrer(row) {
  return { ...publicReferrer(row), ownerManagedAccess: row.admin_access === true };
}

function maskedIc(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.length <= 4) return '*'.repeat(text.length);
  if (text.length <= 8) return `${text.slice(0, 1)}${'*'.repeat(Math.max(2, text.length - 2))}${text.slice(-1)}`;
  return `${text.slice(0, 2)}${'*'.repeat(Math.min(8, Math.max(4, text.length - 6)))}${text.slice(-4)}`;
}

function publicClient(row) {
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.display_name,
    ...(row.login_id ? {loginId: 'ZCuser '+require('./managed-vps-accounts').number(row.login_id)} : {}),
    email: row.email,
    phone: row.phone || '',
    icMasked: maskedIc(row.ic_number),
    status: row.status==='active'&&Access.expired(row)?'expired':row.status,
    ...Access.fields(row),
    createdAt: row.created_at,
    lastLoginAt: row.last_login_at,
    ibCode: row.ib_code || null,
    ibName: row.ib_name || null
  };
}

function detailedClient(row) {
  const client = publicClient(row);
  if (!client) return null;
  return {
    ...client,
    identityNumber: String(row.ic_number || '')
  };
}

function registrationView(row) {
  return {...publicClient(row), decision: row.registration_decision || 'pending',
    reviewedAt: row.registration_reviewed_at || null, reviewedBy: row.registration_reviewed_by || null,
    reason: row.registration_reason || ''};
}

class PostgresAuthStore {
  constructor(databaseUrl) {
    const local = /(?:localhost|127\.0\.0\.1)/i.test(databaseUrl);
    const sslDisabled = String(process.env.PGSSLMODE || '').toLowerCase() === 'disable';
    this.pool = new Pool({
      connectionString: databaseUrl,
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
      ssl: local || sslDisabled ? undefined : { rejectUnauthorized: false }
    });
    guardPool(this.pool, 'Auth');
  }

  async init() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS zencore_ib_referrers (
        id UUID PRIMARY KEY,
        code VARCHAR(48) NOT NULL UNIQUE,
        display_name VARCHAR(80) NOT NULL,
        user_id UUID,
        active BOOLEAN NOT NULL DEFAULT TRUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO zencore_ib_referrers (id, code, display_name, active)
      VALUES ('${DEFAULT_IB_ID}', '${DEFAULT_IB_CODE}', '${DEFAULT_IB_NAME}', TRUE)
      ON CONFLICT (code) DO UPDATE SET
        display_name = EXCLUDED.display_name,
        active = TRUE;

      ALTER TABLE zencore_ib_referrers ADD COLUMN IF NOT EXISTS whatsapp_phone VARCHAR(24),
        ADD COLUMN IF NOT EXISTS admin_access BOOLEAN NOT NULL DEFAULT FALSE;

      CREATE TABLE IF NOT EXISTS zencore_users (
        id UUID PRIMARY KEY,
        display_name VARCHAR(60) NOT NULL,
        email VARCHAR(254) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        ic_number VARCHAR(64),
        phone VARCHAR(24),
        role VARCHAR(16) NOT NULL DEFAULT 'client',
        ib_referrer_id UUID REFERENCES zencore_ib_referrers(id),
        status VARCHAR(20) NOT NULL DEFAULT 'active',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_login_at TIMESTAMPTZ
      );

      ALTER TABLE zencore_users ADD COLUMN IF NOT EXISTS handover_state TEXT, ADD COLUMN IF NOT EXISTS handover_released_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS handover_completed_at TIMESTAMPTZ, ADD COLUMN IF NOT EXISTS handover_generation INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE zencore_users
        ADD COLUMN IF NOT EXISTS ic_number VARCHAR(64),
        ADD COLUMN IF NOT EXISTS phone VARCHAR(24),
        ADD COLUMN IF NOT EXISTS role VARCHAR(16) NOT NULL DEFAULT 'client',
        ADD COLUMN IF NOT EXISTS ib_referrer_id UUID;

      ALTER TABLE zencore_users
        ADD COLUMN IF NOT EXISTS registration_reviewed_at TIMESTAMPTZ,
        ADD COLUMN IF NOT EXISTS registration_reviewed_by UUID REFERENCES zencore_users(id),
        ADD COLUMN IF NOT EXISTS registration_decision VARCHAR(16),
        ADD COLUMN IF NOT EXISTS registration_reason VARCHAR(500);
      CREATE INDEX IF NOT EXISTS zencore_registration_queue_idx ON zencore_users(status, created_at DESC) WHERE role = 'client';

      ALTER TABLE zencore_users
        ALTER COLUMN ic_number TYPE VARCHAR(64);

      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'zencore_users_role_check'
            AND pg_get_constraintdef(oid) NOT ILIKE '%viewer%'
        ) THEN
          ALTER TABLE zencore_users DROP CONSTRAINT zencore_users_role_check;
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'zencore_users_role_check'
        ) THEN
          ALTER TABLE zencore_users
            ADD CONSTRAINT zencore_users_role_check
            CHECK (role IN ('admin','ib','client','viewer'));
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'zencore_users_ib_referrer_fk'
        ) THEN
          ALTER TABLE zencore_users
            ADD CONSTRAINT zencore_users_ib_referrer_fk
            FOREIGN KEY (ib_referrer_id)
            REFERENCES zencore_ib_referrers(id);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'zencore_ib_referrers_user_fk'
        ) THEN
          ALTER TABLE zencore_ib_referrers
            ADD CONSTRAINT zencore_ib_referrers_user_fk
            FOREIGN KEY (user_id)
            REFERENCES zencore_users(id)
            ON DELETE SET NULL;
        END IF;
      END $$;

      CREATE UNIQUE INDEX IF NOT EXISTS zencore_users_ic_number_idx
        ON zencore_users(ic_number)
        WHERE ic_number IS NOT NULL;

      CREATE UNIQUE INDEX IF NOT EXISTS zencore_ib_referrers_user_idx
        ON zencore_ib_referrers(user_id)
        WHERE user_id IS NOT NULL;

      CREATE OR REPLACE FUNCTION zencore_lock_ib_assignment()
      RETURNS trigger AS $zencore$
      BEGIN
        IF OLD.ib_referrer_id IS NOT NULL
           AND NEW.ib_referrer_id IS DISTINCT FROM OLD.ib_referrer_id
           AND COALESCE(current_setting('zencore.admin_ib_reassignment', TRUE), '') <> 'on' THEN
          RAISE EXCEPTION 'IB assignment is immutable';
        END IF;
        RETURN NEW;
      END;
      $zencore$ LANGUAGE plpgsql;

      DROP TRIGGER IF EXISTS zencore_users_lock_ib_assignment ON zencore_users;
      CREATE TRIGGER zencore_users_lock_ib_assignment
        BEFORE UPDATE OF ib_referrer_id ON zencore_users
        FOR EACH ROW EXECUTE FUNCTION zencore_lock_ib_assignment();

      CREATE TABLE IF NOT EXISTS zencore_sessions (
        id UUID PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES zencore_users(id) ON DELETE CASCADE,
        token_hash CHAR(64) NOT NULL UNIQUE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS zencore_sessions_user_id_idx
        ON zencore_sessions(user_id);
      CREATE INDEX IF NOT EXISTS zencore_sessions_expires_at_idx
        ON zencore_sessions(expires_at);

      CREATE TABLE IF NOT EXISTS zencore_system_admin_activity (
        id BIGSERIAL PRIMARY KEY,
        actor_id UUID NOT NULL,
        actor_email TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT,
        status INTEGER,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS zencore_system_settings (
        setting_key VARCHAR(64) PRIMARY KEY,
        setting_value JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      INSERT INTO zencore_system_settings (setting_key, setting_value)
      VALUES ('registration_enabled', 'true'::jsonb)
      ON CONFLICT (setting_key) DO NOTHING;
    `);
    const accessMigration=await this.pool.query(require('./account-access-migration'));
    console.log('ZenCore 14-day access ready; initialized clients:',accessMigration.at?.(-1)?.rows?.[0]?.initialized_clients??0);
    await this.deleteExpiredSessions();
  }


  async getAutoEntryPause() {
    const result = await this.pool.query(
      "SELECT setting_value, updated_at FROM zencore_system_settings WHERE setting_key='auto_entry_paused'"
    );
    const row = result.rows[0];
    return { paused: row?.setting_value === true, changedAt: row ? new Date(row.updated_at).getTime() : 0 };
  }

  async setAutoEntryPause(paused) {
    await this.pool.query(
      `INSERT INTO zencore_system_settings(setting_key,setting_value) VALUES('auto_entry_paused',$1::jsonb)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=clock_timestamp()
       WHERE zencore_system_settings.setting_value IS DISTINCT FROM EXCLUDED.setting_value`,
      [JSON.stringify(paused)]
    );
    return this.getAutoEntryPause();
  }

  async getTradeMonitorSettings() {
    const r=await this.pool.query("SELECT setting_value FROM zencore_system_settings WHERE setting_key='user_trade_monitor'");
    return r.rows[0]?.setting_value || require('./admin-user-trade-service').defaults();
  }
  async setTradeMonitorSettings(value) {
    await this.pool.query("INSERT INTO zencore_system_settings(setting_key,setting_value,updated_at) VALUES('user_trade_monitor',$1::jsonb,NOW()) ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=NOW()",[JSON.stringify(value)]);
    return value;
  }

  async getSystemSettings() {
    const result = await this.pool.query(
      `SELECT setting_key, setting_value, updated_at
       FROM zencore_system_settings
       WHERE setting_key = 'registration_enabled'
       LIMIT 1`
    );
    const row = result.rows[0];
    return {
      registrationEnabled: row ? row.setting_value === true : true,
      updatedAt: row?.updated_at || null
    };
  }

  async setRegistrationEnabled(enabled) {
    const result = await this.pool.query(
      `INSERT INTO zencore_system_settings (setting_key, setting_value, updated_at)
       VALUES ('registration_enabled', $1::jsonb, NOW())
       ON CONFLICT (setting_key) DO UPDATE SET
         setting_value = EXCLUDED.setting_value,
         updated_at = NOW()
       RETURNING setting_value, updated_at`,
      [JSON.stringify(enabled === true)]
    );
    return {
      registrationEnabled: result.rows[0]?.setting_value === true,
      updatedAt: result.rows[0]?.updated_at || null
    };
  }

  async listRoleAccounts({ search, offset, limit, reservedEmail }) {
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.role, u.status, u.access_expires_at,
              u.handover_state, ib.code AS ib_code, COALESCE(ib.active AND ib.admin_access,FALSE) AS ib_partner_access
       FROM zencore_users u LEFT JOIN zencore_ib_referrers ib ON ib.user_id=u.id
       WHERE LOWER(u.email)<>ALL($1::text[]) AND u.status IN ('active','disabled')
         AND (strpos(LOWER(u.email), $2)>0 OR strpos(LOWER(u.display_name), $2)>0)
       ORDER BY LOWER(u.display_name),u.id LIMIT $3 OFFSET $4`,
      [[OWNER_EMAIL, reservedEmail], search, limit, offset]
    );
    return result.rows.map(publicUser);
  }

  async changeAccountRole(actor, id, input) {
    const { role, expectedRole, reservedEmail, ibCode } = input;
    const db = await this.pool.connect();
    try {
      await db.query('BEGIN');
      // Keep one lock order for role changes and owner admin access changes.
      const owner = (await db.query('SELECT id,email,role,status FROM zencore_users WHERE id=$1 FOR SHARE', [actor.id])).rows[0];
      if (systemRole(owner) !== 'owner') throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
      const user = (await db.query('SELECT * FROM zencore_users WHERE id=$1 FOR UPDATE', [id])).rows[0];
      assertEditableAccount(user, expectedRole);
      if (reservedEmail && user.email.toLowerCase() === reservedEmail) {
        throw require('./auth-service').authError('FORBIDDEN', 'Akaun demo umum dilindungi.', 403);
      }
      if (user.role !== role) {
        const ib = (await db.query('SELECT code,admin_access FROM zencore_ib_referrers WHERE user_id=$1 FOR UPDATE', [id])).rows[0];
        assertIbCode(input, ib?.code);
        if (role === 'ib' && !ib) {
          await db.query(`INSERT INTO zencore_ib_referrers (id,code,display_name,user_id,active)
                          VALUES ($1,$2,$3,$4,$5)`, [crypto.randomUUID(), ibCode, user.display_name, id, user.status === 'active']);
        } else if (ib && (role === 'ib' || user.role === 'ib' || ib.admin_access)) {
          await db.query('UPDATE zencore_ib_referrers SET active=$2, admin_access=FALSE WHERE user_id=$1', [id, role === 'ib' && user.status === 'active']);
        }
        await db.query('UPDATE zencore_users SET role=$2 WHERE id=$1', [id, role]);
        await db.query('DELETE FROM zencore_sessions WHERE user_id=$1', [id]);
        await db.query(`INSERT INTO zencore_system_admin_activity (actor_id,actor_email,action,target,status)
                        VALUES ($1,$2,$3,$4,200)`, [owner.id, owner.email, `roles/${user.role}/${role}`, user.email]);
      }
      await db.query('COMMIT');
      return { changed: user.role !== role, role };
    } catch (error) {
      await db.query('ROLLBACK');
      if (error.code === '23505') throw require('./auth-service').authError('IB_CODE_EXISTS', 'Kod IB ini sudah digunakan.', 409);
      throw error;
    } finally {
      db.release();
    }
  }

  async setAdminIbAccess(actor, id, enabled) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const owner = (await client.query(
        'SELECT id,email,role,status FROM zencore_users WHERE id=$1 FOR SHARE', [actor.id]
      )).rows[0];
      if (systemRole(owner) !== 'owner') throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
      const user = (await client.query(
        'SELECT id,email,role,status FROM zencore_users WHERE id=$1 FOR UPDATE', [id]
      )).rows[0];
      assertEditableAccount(user, 'admin');
      if (enabled && user.status !== 'active') throw require('./auth-service').authError('ADMIN_DISABLED', 'Aktifkan akaun System Admin dahulu.', 409);
      const referrer = (await client.query(
        'UPDATE zencore_ib_referrers SET active=$2,admin_access=$2 WHERE user_id=$1 AND code<>$3 RETURNING code',
        [id, enabled, DEFAULT_IB_CODE]
      )).rows[0];
      if (!referrer) throw require('./auth-service').authError('IB_PROFILE_NOT_FOUND', 'Akaun admin ini belum dipautkan kepada profil IB.', 404);
      await client.query(
        'INSERT INTO zencore_system_admin_activity(actor_id,actor_email,action,target,status) VALUES($1,$2,$3,$4,200)',
        [owner.id, owner.email, enabled ? 'admin/ib-access/grant' : 'admin/ib-access/revoke', user.email]
      );
      await client.query('COMMIT');
      return { enabled, ibCode: referrer.code };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async listSystemAdmins() {
    const result = await this.pool.query(
      "SELECT id, display_name, email, role, status, last_login_at, created_at FROM zencore_users WHERE role='admin' AND LOWER(email)<>$1 ORDER BY email",
      [OWNER_EMAIL]
    );
    return result.rows.map(publicUser);
  }

  async beginAdminActivity(actor, action, target = null) {
    const result = await this.pool.query(
      'INSERT INTO zencore_system_admin_activity(actor_id,actor_email,action,target) VALUES($1,$2,$3,$4) RETURNING id',
      [actor.id, actor.email, action, target]
    );
    return result.rows[0].id;
  }

  async finishAdminActivity(id, status) {
    await this.pool.query('UPDATE zencore_system_admin_activity SET status=$2 WHERE id=$1', [id, status]);
  }

  async listSystemAdminActivity(before = null) {
    const result = await this.pool.query(
      `SELECT id, actor_email AS "actorEmail", action, target, status, created_at AS "createdAt"
       FROM zencore_system_admin_activity WHERE ($1::bigint IS NULL OR id<$1)
       ORDER BY id DESC LIMIT 51`, [before]
    );
    return result.rows;
  }

  async changeSystemAdmin(actor, input) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      // Check against the current authenticated account, inside the role-change transaction.
      const owner = await client.query(
        "SELECT id FROM zencore_users WHERE id=$1 AND LOWER(email)=$2 AND role='admin' AND status='active' FOR SHARE",
        [actor.id, OWNER_EMAIL]
      );
      if (!owner.rowCount) throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
      let result;
      if (input.passwordHash) {
        if (input.email === OWNER_EMAIL) throw require('./auth-service').authError('FORBIDDEN', 'Akses owner dilindungi.', 403);
        result = await client.query(
          `INSERT INTO zencore_users(id,display_name,email,password_hash,role,status)
           VALUES ($1,$2,$3,$4,'admin','active')
           ON CONFLICT (email) DO UPDATE SET display_name=EXCLUDED.display_name,
             password_hash=EXCLUDED.password_hash,status='active'
           WHERE zencore_users.role='admin' AND zencore_users.status='disabled'
           RETURNING *`,
          [crypto.randomUUID(), input.displayName, input.email, input.passwordHash]
        );
      } else {
        result = await client.query(
          "UPDATE zencore_users SET status='disabled' WHERE id=$1 AND LOWER(email)<>$2 AND role='admin' AND status='active' RETURNING *",
          [input.id, OWNER_EMAIL]
        );
      }
      const row = result.rows[0];
      if (row) {
        if (!input.passwordHash) await client.query('UPDATE zencore_ib_referrers SET active=FALSE,admin_access=FALSE WHERE user_id=$1 AND admin_access', [row.id]);
        await client.query('DELETE FROM zencore_sessions WHERE user_id=$1', [row.id]);
        await client.query(
          'INSERT INTO zencore_system_admin_activity(actor_id,actor_email,action,target,status) VALUES($1,$2,$3,$4,200)',
          [actor.id, actor.email, input.passwordHash ? 'admin/grant' : 'admin/revoke', row.email]
        );
      }
      await client.query('COMMIT');
      return publicUser(row);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async setUserRole(userId, role) {
    if (!USER_ROLES.includes(role)) throw new Error('Invalid user role');
    const result = await this.pool.query(
      `UPDATE zencore_users SET role = $2 WHERE id = $1 RETURNING id, role`,
      [userId, role]
    );
    return result.rows[0] || null;
  }


  async upsertPublicViewer({ displayName, email, passwordHash }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const existing = await this.pool.query(
      `SELECT id, role FROM zencore_users WHERE LOWER(email) = $1 LIMIT 1`,
      [normalizedEmail]
    );
    if (existing.rows[0] && existing.rows[0].role !== 'viewer') {
      const error = new Error('Public viewer email belongs to a non-viewer account');
      error.code = 'VIEWER_EMAIL_CONFLICT';
      throw error;
    }
    const result = await this.pool.query(
      `INSERT INTO zencore_users
        (id, display_name, email, password_hash, role, status, ic_number, phone, ib_referrer_id)
       VALUES ($1, $2, $3, $4, 'viewer', 'active', NULL, NULL, NULL)
       ON CONFLICT (email) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         password_hash = EXCLUDED.password_hash,
         role = 'viewer',
         status = 'active',
         ic_number = NULL,
         phone = NULL,
         ib_referrer_id = NULL
       RETURNING *`,
      [crypto.randomUUID(), displayName, normalizedEmail, passwordHash]
    );
    return publicUser(result.rows[0]);
  }

  async getPromotionContact(code) {
    const result = await this.pool.query(
      `SELECT ref.code, ref.display_name, ref.active, u.status AS user_status,
              COALESCE(ref.whatsapp_phone, u.phone) AS phone
       FROM zencore_ib_referrers ref LEFT JOIN zencore_users u ON u.id = ref.user_id
       WHERE ref.code = $1 LIMIT 1`, [code]);
    const row = result.rows[0];
    return row ? { code: row.code, displayName: row.display_name, active: row.active,
      userStatus: row.user_status, phone: row.phone || '' } : null;
  }

  async setPromotionPhone(code, phone) {
    const result = await this.pool.query(
      'UPDATE zencore_ib_referrers SET whatsapp_phone = $2 WHERE code = $1 RETURNING code', [code, phone]);
    return result.rowCount > 0;
  }

  async resolveReferrer(code, defaultCode = DEFAULT_IB_CODE) {
    const requestedCode = String(code || '').trim().toLowerCase();
    const desiredCode = requestedCode || defaultCode;
    let result = await this.pool.query(
      `SELECT id, code, display_name, user_id, active
       FROM zencore_ib_referrers
       WHERE code = $1 AND active = TRUE
       LIMIT 1`,
      [desiredCode]
    );
    if (!result.rows[0] && desiredCode !== defaultCode) {
      result = await this.pool.query(
        `SELECT id, code, display_name, user_id, active
         FROM zencore_ib_referrers
         WHERE code = $1 AND active = TRUE
         LIMIT 1`,
        [defaultCode]
      );
    }
    return publicReferrer(result.rows[0], requestedCode);
  }

  async createIbReferrer({ code, displayName, userId = null }) {
    const result = await this.pool.query(
      `INSERT INTO zencore_ib_referrers (id, code, display_name, user_id, active)
       VALUES ($1, $2, $3, $4, TRUE)
       ON CONFLICT (code) DO UPDATE SET
         display_name = EXCLUDED.display_name,
         user_id = COALESCE(EXCLUDED.user_id, zencore_ib_referrers.user_id),
         active = TRUE
       RETURNING id, code, display_name, user_id, active`,
      [crypto.randomUUID(), code, displayName, userId]
    );
    return publicReferrer(result.rows[0]);
  }

  async createUser({
    displayName, email, passwordHash, icNumber = null, phone = null,
    ibReferrerId = null, role = 'client', status = 'active'
  }) {
    if (!USER_ROLES.includes(role)) throw new Error('Invalid user role');
    try {
      const result = await this.pool.query(
        `WITH inserted AS (
           INSERT INTO zencore_users
             (id, display_name, email, password_hash, ic_number, phone, ib_referrer_id, role, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING *
         )
         SELECT inserted.*,
                ref.code AS ib_code,
                ref.display_name AS ib_name
         FROM inserted
         LEFT JOIN zencore_ib_referrers ref ON ref.id = inserted.ib_referrer_id`,
        [
          crypto.randomUUID(), displayName, email, passwordHash,
          icNumber || null, phone || null, ibReferrerId || null, role, status
        ]
      );
      return publicUser(result.rows[0]);
    } catch (error) {
      if (error?.code === '23505') {
        const duplicate = new Error('Account data already registered');
        if (String(error.constraint || '').includes('ic_number')) duplicate.code = 'IC_EXISTS';
        else duplicate.code = 'EMAIL_EXISTS';
        throw duplicate;
      }
      throw error;
    }
  }

  async createIbAccount({ displayName, code, email, passwordHash, phone = null }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const userId = crypto.randomUUID();
      const userResult = await client.query(
        `INSERT INTO zencore_users
          (id, display_name, email, password_hash, phone, role, status)
         VALUES ($1, $2, $3, $4, $5, 'ib', 'active')
         RETURNING id, display_name, email, role, status, created_at, last_login_at`,
        [userId, displayName, email, passwordHash, phone || null]
      );
      const referrerResult = await client.query(
        `INSERT INTO zencore_ib_referrers
          (id, code, display_name, user_id, active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id, code, display_name, user_id, active, created_at`,
        [crypto.randomUUID(), code, displayName, userId]
      );
      await client.query('COMMIT');
      return {
        user: publicUser(userResult.rows[0]),
        referrer: publicReferrer(referrerResult.rows[0])
      };
    } catch (error) {
      await client.query('ROLLBACK');
      if (error?.code === '23505') {
        const duplicate = new Error('IB account already exists');
        duplicate.code = String(error.constraint || '').includes('zencore_ib_referrers')
          ? 'IB_CODE_EXISTS'
          : 'EMAIL_EXISTS';
        throw duplicate;
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async setIbActive(referrerId, active) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const account = (await client.query(
        'SELECT u.role FROM zencore_ib_referrers ref JOIN zencore_users u ON u.id=ref.user_id WHERE ref.id=$1 FOR UPDATE OF u',
        [referrerId]
      )).rows[0];
      if (active && account && account.role !== 'ib') {
        await client.query('ROLLBACK');
        return null;
      }
      const result = await client.query(
        `UPDATE zencore_ib_referrers
         SET active = $2
         WHERE id = $1 AND code <> $3 AND NOT admin_access
         RETURNING id, code, display_name, user_id, active`,
        [referrerId, active === true, DEFAULT_IB_CODE]
      );
      const referrer = result.rows[0];
      if (!referrer) {
        await client.query('ROLLBACK');
        return null;
      }
      if (referrer.user_id) {
        await client.query(
          `UPDATE zencore_users SET status = $2 WHERE id = $1 AND role = 'ib'`,
          [referrer.user_id, active === true ? 'active' : 'disabled']
        );
      }
      await client.query('COMMIT');
      return publicReferrer(referrer);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async adminOverview() {
    const [stats, ibs, clients] = await Promise.all([
      this.pool.query(
        `SELECT
          (SELECT COUNT(*)::int FROM zencore_ib_referrers WHERE code <> $1) AS total_ibs,
          (SELECT COUNT(*)::int FROM zencore_ib_referrers WHERE code <> $1 AND active = TRUE) AS active_ibs,
          (SELECT COUNT(*)::int FROM zencore_users WHERE role = 'client') AS total_clients,
          (SELECT COUNT(*)::int FROM zencore_users WHERE role = 'client' AND status = 'active' AND access_expires_at>NOW()) AS active_clients,
          (SELECT COUNT(*)::int FROM zencore_users WHERE role = 'client' AND created_at >= CURRENT_DATE) AS today_clients`,
        [DEFAULT_IB_CODE]
      ),
      this.listIbReferrersWithCounts(),
      this.listClientsForAdmin({ limit: 12 })
    ]);
    return {
      stats: stats.rows[0] || {
        total_ibs: 0, active_ibs: 0, total_clients: 0, active_clients: 0, today_clients: 0
      },
      ibs,
      latestClients: clients
    };
  }

  async listIbReferrersWithCounts() {
    const result = await this.pool.query(
      `SELECT ref.id, ref.code, ref.display_name, ref.user_id, ref.active, ref.admin_access, ref.created_at,
              COUNT(u.id)::int AS client_count
       FROM zencore_ib_referrers ref
       LEFT JOIN zencore_users u
         ON u.ib_referrer_id = ref.id AND u.role = 'client'
       GROUP BY ref.id
       ORDER BY CASE WHEN ref.code = $1 THEN 0 ELSE 1 END, ref.created_at ASC`,
      [DEFAULT_IB_CODE]
    );
    return result.rows.map(adminReferrer);
  }

  async listClientsForAdmin({ ibCode = '', limit = 200, offset = 0 } = {}) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    const values = [];
    let filter = '';
    if (ibCode) {
      values.push(String(ibCode).toLowerCase());
      filter = `AND ref.code = $1`;
    }
    values.push(safeLimit);
    const limitIndex = values.length;
    values.push(Math.max(0, Math.floor(Number(offset) || 0)));
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.phone, u.ic_number, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
              ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_users u
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE u.role = 'client' ${filter}
       ORDER BY u.created_at DESC, u.id
       LIMIT $${limitIndex} OFFSET $${limitIndex + 1}`,
      values
    );
    // Resolve the permanent managed ID independently of the user's updated name/email.
    if(result.rows.length&&(await this.pool.query("SELECT to_regclass('zencore_managed_login_aliases') AS name")).rows[0]?.name){
      const aliases=await this.pool.query('SELECT user_id,login_id FROM zencore_managed_login_aliases WHERE user_id=ANY($1::uuid[])',[result.rows.map(row=>row.id)]);
      const byId=new Map(aliases.rows.map(row=>[row.user_id,row.login_id]));
      for(const row of result.rows)row.login_id=byId.get(row.id)||null;
    }
    return result.rows.map(publicClient);
  }

  async ibOverview(userId) {
    const refResult = await this.pool.query(
      `SELECT id, code, display_name, user_id, active
       FROM zencore_ib_referrers
       WHERE user_id = $1
       LIMIT 1`,
      [userId]
    );
    const referrer = refResult.rows[0];
    if (!referrer) return null;
    const [stats, clients] = await Promise.all([
      this.pool.query(
        `SELECT
          COUNT(*)::int AS total_clients,
          COUNT(*) FILTER (WHERE status = 'active' AND access_expires_at>NOW())::int AS active_clients,
          COUNT(*) FILTER (WHERE created_at >= CURRENT_DATE)::int AS today_clients
         FROM zencore_users
         WHERE role = 'client' AND ib_referrer_id = $1`,
        [referrer.id]
      ),
      this.listClientsForIb(userId, { limit: 200 })
    ]);
    return {
      referrer: publicReferrer(referrer),
      stats: stats.rows[0] || { total_clients: 0, active_clients: 0, today_clients: 0 },
      clients
    };
  }

  async listClientsForIb(userId, { limit = 200, offset = 0 } = {}) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.phone, u.ic_number, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
              ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_ib_referrers ref
       JOIN zencore_users u
         ON u.ib_referrer_id = ref.id AND u.role = 'client'
       WHERE ref.user_id = $1 AND ref.active
       ORDER BY u.created_at DESC, u.id
       LIMIT $2 OFFSET $3`,
      [userId, safeLimit, Math.max(0, Math.floor(Number(offset) || 0))]
    );
    return result.rows.map(publicClient);
  }


  async listRegistrations({status = 'pending', offset = 0, limit = 50} = {}) {
    const result = await this.pool.query(`SELECT u.*, ref.code AS ib_code, ref.display_name AS ib_name FROM zencore_users u
      LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
      WHERE u.role = 'client' AND (u.status IN ('pending','rejected') OR u.registration_decision IS NOT NULL)
      AND ($1 = 'all' OR ($1 = 'pending' AND u.status = 'pending') OR u.registration_decision = $1)
      ORDER BY u.created_at DESC, u.id LIMIT $2 OFFSET $3`, [status, limit, offset]);
    // Count independently so an empty last page still reports the correct total.
    const count = await this.pool.query(`SELECT COUNT(*)::int AS total FROM zencore_users
      WHERE role = 'client' AND (status IN ('pending','rejected') OR registration_decision IS NOT NULL)
      AND ($1 = 'all' OR ($1 = 'pending' AND status = 'pending') OR registration_decision = $1)`, [status]);
    return { registrations: result.rows.map(registrationView), total: count.rows[0].total, offset, limit };
  }

  async reviewRegistration(clientId, adminId, decision, reason) {
    const result = await this.pool.query(`UPDATE zencore_users SET status = $3,
      registration_decision = $4, registration_reviewed_at = NOW(), registration_reviewed_by = $2,
      registration_reason = $5 WHERE id = $1 AND role = 'client' AND status = 'pending'
      RETURNING *`, [clientId, adminId, decision === 'approve' ? 'active' : 'rejected', decision === 'approve' ? 'approved' : 'rejected', reason]);
    return result.rows[0] ? registrationView(result.rows[0]) : null;
  }

  async renewClientAccessForAdmin(clientId,adminId=null) {
    const c=await this.pool.connect();
    try{
      await c.query('BEGIN');
      const result=await c.query(`UPDATE zencore_users SET status='active',access_activated_at=NOW(),
        access_expires_at=NOW()+INTERVAL '336 hours' WHERE id=$1 AND role='client' AND status IN ('active','disabled') RETURNING *`,[clientId]);
      const row=result.rows[0];if(!row){await c.query('ROLLBACK');return null;}
      await c.query('INSERT INTO zencore_access_renewals(user_id,admin_id,activated_at,expires_at) VALUES($1,$2,$3,$4)',[clientId,adminId,row.access_activated_at,row.access_expires_at]);
      await c.query('DELETE FROM zencore_sessions WHERE user_id=$1',[clientId]);
      const enriched=await c.query(`SELECT u.*,ref.code AS ib_code,ref.display_name AS ib_name FROM zencore_users u LEFT JOIN zencore_ib_referrers ref ON ref.id=u.ib_referrer_id WHERE u.id=$1`,[clientId]);
      await c.query('COMMIT');return publicClient(enriched.rows[0]);
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }

  async setClientActiveForAdmin(clientId, active, adminId=null) {
    if(active===true)return this.renewClientAccessForAdmin(clientId,adminId);
    const result = await this.pool.query(
      `UPDATE zencore_users
       SET status = $2
       WHERE id = $1 AND role = 'client' AND status IN ('active','disabled')
       RETURNING id, display_name, email, phone, ic_number, status, created_at, last_login_at, ib_referrer_id`,
      [clientId, active === true ? 'active' : 'disabled']
    );
    const row = result.rows[0];
    if (!row) return null;
    const enriched = await this.pool.query(
      `SELECT u.*, ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_users u
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE u.id = $1`,
      [clientId]
    );
    return publicClient(enriched.rows[0]);
  }


  async reassignClientForAdmin(clientId, ibCode) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const referrerResult = await client.query(
        `SELECT id, code, display_name, user_id, active
         FROM zencore_ib_referrers
         WHERE code = $1
         LIMIT 1
         FOR UPDATE`,
        [String(ibCode || '').trim().toLowerCase()]
      );
      const referrer = referrerResult.rows[0];
      if (!referrer) {
        await client.query('ROLLBACK');
        return { client: null, referrer: null };
      }
      await client.query(
        `SELECT set_config('zencore.admin_ib_reassignment', 'on', TRUE)`
      );
      const updated = await client.query(
        `UPDATE zencore_users
         SET ib_referrer_id = $2
         WHERE id = $1 AND role = 'client'
         RETURNING id`,
        [clientId, referrer.id]
      );
      if (!updated.rows[0]) {
        await client.query('ROLLBACK');
        return { client: null, referrer: publicReferrer(referrer) };
      }
      const enriched = await client.query(
        `SELECT u.id, u.display_name, u.email, u.phone, u.ic_number, u.status,
                u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
                ref.code AS ib_code, ref.display_name AS ib_name
         FROM zencore_users u
         LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
         WHERE u.id = $1`,
        [clientId]
      );
      await client.query('COMMIT');
      return {
        client: publicClient(enriched.rows[0]),
        referrer: publicReferrer(referrer)
      };
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async promoteClientToIbForAdmin(clientId, { code, displayName = '' }) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const userResult = await client.query(
        `SELECT id, display_name, email, role, status, created_at, last_login_at
         FROM zencore_users
         WHERE id = $1 AND role = 'client'
         LIMIT 1
         FOR UPDATE`,
        [clientId]
      );
      const userRow = userResult.rows[0];
      if (!userRow) {
        await client.query('ROLLBACK');
        return null;
      }

      const existingCode = await client.query(
        `SELECT id FROM zencore_ib_referrers WHERE code = $1 LIMIT 1`,
        [code]
      );
      if (existingCode.rows[0]) {
        const error = new Error('IB code already registered');
        error.code = 'IB_CODE_EXISTS';
        throw error;
      }

      await client.query(
        `SELECT set_config('zencore.admin_ib_reassignment', 'on', TRUE)`
      );
      const promotedResult = await client.query(
        `UPDATE zencore_users
         SET role = 'ib', ib_referrer_id = NULL, status = 'active'
         WHERE id = $1 AND role = 'client'
         RETURNING id, display_name, email, role, status, created_at, last_login_at`,
        [clientId]
      );
      const promoted = promotedResult.rows[0];
      const referrerResult = await client.query(
        `INSERT INTO zencore_ib_referrers
          (id, code, display_name, user_id, active)
         VALUES ($1, $2, $3, $4, TRUE)
         RETURNING id, code, display_name, user_id, active, created_at`,
        [crypto.randomUUID(), code, displayName || userRow.display_name, clientId]
      );
      await client.query('COMMIT');
      return {
        user: publicUser(promoted),
        referrer: publicReferrer(referrerResult.rows[0])
      };
    } catch (error) {
      await client.query('ROLLBACK');
      if (error?.code === '23505') {
        const duplicate = new Error('IB code already registered');
        duplicate.code = 'IB_CODE_EXISTS';
        throw duplicate;
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async setClientActiveForIb(ibUserId, clientId, active) {
    const result = await this.pool.query(
      `UPDATE zencore_users u
       SET status = $3
       FROM zencore_ib_referrers ref
       WHERE u.id = $2
         AND u.role = 'client' AND u.status IN ('active','disabled')
         AND ($3='disabled' OR u.access_expires_at>NOW())
         AND u.ib_referrer_id = ref.id
         AND ref.user_id = $1 AND ref.active
       RETURNING u.id`,
      [ibUserId, clientId, active === true ? 'active' : 'disabled']
    );
    if (!result.rows[0]) return null;
    const rows = await this.listClientsForIb(ibUserId, { limit: 500 });
    return rows.find(item => item.id === clientId) || null;
  }


  async getIbDetailForAdmin(code) {
    const result = await this.pool.query(
      `SELECT ref.id, ref.code, ref.display_name, ref.user_id, ref.active, ref.admin_access, ref.created_at,
              COUNT(u.id)::int AS client_count
       FROM zencore_ib_referrers ref
       LEFT JOIN zencore_users u
         ON u.ib_referrer_id = ref.id AND u.role = 'client'
       WHERE ref.code = $1
       GROUP BY ref.id
       LIMIT 1`,
      [String(code || '').trim().toLowerCase()]
    );
    const referrer = result.rows[0];
    if (!referrer) return null;
    const clients = await this.listClientsForAdmin({ ibCode: referrer.code, limit: 500 });
    return { referrer: adminReferrer(referrer), clients };
  }

  async getClientForAdmin(clientId) {
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.phone, u.ic_number, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
              ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_users u
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE u.id = $1 AND u.role = 'client'
       LIMIT 1`,
      [clientId]
    );
    return detailedClient(result.rows[0]);
  }

  async getClientForIb(ibUserId, clientId) {
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.phone, u.ic_number, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
              ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_ib_referrers ref
       JOIN zencore_users u
         ON u.ib_referrer_id = ref.id AND u.role = 'client'
       WHERE ref.user_id = $1 AND ref.active AND u.id = $2
       LIMIT 1`,
      [ibUserId, clientId]
    );
    return publicClient(result.rows[0]);
  }

  async getOwnClientProfile(userId) {
    return this.getClientForAdmin(userId);
  }

  async updateOwnClientProfile(userId, { displayName, email, phone, icNumber }) {
    try {
      const result = await this.pool.query(
        `UPDATE zencore_users
         SET display_name = $2, email = $3, phone = $4, ic_number = $5
         WHERE id = $1 AND role = 'client' AND status = 'active'
         RETURNING id`,
        [userId, displayName, email, phone, icNumber || null]
      );
      if (!result.rows[0]) return null;
      return this.getClientForAdmin(userId);
    } catch (error) {
      if (error?.code === '23505') {
        const duplicate = new Error('Account data already registered');
        if (String(error.constraint || '').includes('ic_number')) duplicate.code = 'IC_EXISTS';
        else duplicate.code = 'EMAIL_EXISTS';
        throw duplicate;
      }
      throw error;
    }
  }

  async updateClientProfileForAdmin(clientId, { displayName, email, phone, icNumber }) {
    try {
      const result = await this.pool.query(
        `UPDATE zencore_users
         SET display_name = $2, email = $3, phone = $4, ic_number = $5
         WHERE id = $1 AND role = 'client'
         RETURNING id`,
        [clientId, displayName, email, phone, icNumber || null]
      );
      if (!result.rows[0]) return null;
      return this.getClientForAdmin(clientId);
    } catch (error) {
      if (error?.code === '23505') {
        const duplicate = new Error('Account data already registered');
        if (String(error.constraint || '').includes('ic_number')) duplicate.code = 'IC_EXISTS';
        else duplicate.code = 'EMAIL_EXISTS';
        throw duplicate;
      }
      throw error;
    }
  }

  async updatePasswordForUser(userId, passwordHash, requiredRole = null, ibUserId = null) {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const values = [userId, passwordHash];
      let roleFilter = '';
      if (requiredRole) {
        values.push(requiredRole);
        roleFilter = ' AND role = $3';
      }
      let ibFilter = '';
      if (ibUserId) {
        values.push(ibUserId);
        ibFilter = ` AND u.role = 'client' AND u.status IN ('active','disabled')
          AND EXISTS (
            SELECT 1 FROM zencore_ib_referrers ref
            JOIN zencore_users actor ON actor.id = ref.user_id
            WHERE ref.id = u.ib_referrer_id AND ref.user_id = $${values.length} AND ref.active
              AND actor.status = 'active'
              AND (actor.role = 'ib' OR (actor.role = 'admin' AND ref.admin_access))
            FOR SHARE OF ref, actor
          )`;
      }
      const result = await client.query(
        `UPDATE zencore_users u
         SET password_hash = $2
         WHERE id = $1${roleFilter}${ibFilter}
         RETURNING id`,
        values
      );
      if (!result.rows[0]) {
        await client.query('ROLLBACK');
        return false;
      }
      await client.query('DELETE FROM zencore_sessions WHERE user_id = $1', [userId]);
      await client.query('COMMIT');
      return true;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async findUserForLogin(email) {
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.password_hash, u.role, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at, ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_users u
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE u.email = $1
       LIMIT 1`,
      [email]
    );
    return result.rows[0] || null;
  }

  async findUserByIdForLogin(userId) {
    const result = await this.pool.query(
      `SELECT u.id, u.display_name, u.email, u.password_hash, u.role, u.status,
              u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at, ref.code AS ib_code, ref.display_name AS ib_name
       FROM zencore_users u
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE u.id = $1
       LIMIT 1`,
      [userId]
    );
    return result.rows[0] || null;
  }

  async markLogin(userId) {
    await this.pool.query(
      `UPDATE zencore_users SET last_login_at = NOW() WHERE id = $1`,
      [userId]
    );
  }

  async createSession({ userId, tokenHash, expiresAt, expectedRole, expectedPasswordHash }) {
    if (expectedRole) {
      const result = await this.pool.query(
        `WITH account AS (
           SELECT id FROM zencore_users WHERE id=$2 AND role=$5 AND password_hash=$6 AND status='active' FOR SHARE
         ) INSERT INTO zencore_sessions (id,user_id,token_hash,expires_at)
         SELECT $1::uuid,id,$3::char(64),$4::timestamptz FROM account`,
        [crypto.randomUUID(), userId, tokenHash, expiresAt, expectedRole, expectedPasswordHash]
      );
      return result.rowCount === 1;
    }
    await this.pool.query('INSERT INTO zencore_sessions (id,user_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)',
      [crypto.randomUUID(), userId, tokenHash, expiresAt]);
    return true;
  }

  async findSession(tokenHash) {
    const result = await this.pool.query(
      `SELECT s.id AS session_id, s.expires_at,
              u.id, u.display_name, u.email, u.role, u.status, u.handover_state, u.access_activated_at, u.access_expires_at, u.created_at, u.last_login_at,
              ref.code AS ib_code, ref.display_name AS ib_name,
              EXISTS (SELECT 1 FROM zencore_ib_referrers own WHERE own.user_id=u.id AND own.active AND own.admin_access) AS ib_partner_access
       FROM zencore_sessions s
       JOIN zencore_users u ON u.id = s.user_id
       LEFT JOIN zencore_ib_referrers ref ON ref.id = u.ib_referrer_id
       WHERE s.token_hash = $1
         AND s.expires_at > NOW()
         AND u.status = 'active' AND (u.role<>'client' OR u.handover_state IN ('ADMIN_SETUP','USER_PROFILE') OR u.access_expires_at>NOW())
       LIMIT 1`,
      [tokenHash]
    );
    const row = result.rows[0];
    if (!row) return null;
    await this.pool.query(
      `UPDATE zencore_sessions SET last_seen_at = NOW() WHERE id = $1`,
      [row.session_id]
    );
    return { sessionId: row.session_id, expiresAt: row.expires_at, user: publicUser(row) };
  }

  async deleteSession(tokenHash) {
    await this.pool.query(`DELETE FROM zencore_sessions WHERE token_hash = $1`, [tokenHash]);
  }

  async deleteExpiredSessions() {
    await this.pool.query(`DELETE FROM zencore_sessions WHERE expires_at <= NOW()`);
  }

  async close() {
    await this.pool.end();
  }
}

class MemoryAuthStore {
  constructor() {
    this.usersByEmail = new Map();
    this.usersById = new Map();
    this.usersByIc = new Map();
    this.sessions = new Map();
    this.systemAdminActivity = [];
    this.referrersByCode = new Map();
    this.referrersByCode.set(DEFAULT_IB_CODE, {
      id: DEFAULT_IB_ID,
      code: DEFAULT_IB_CODE,
      display_name: DEFAULT_IB_NAME,
      user_id: null,
      active: true,
      created_at: new Date()
    });
  }

  async init() {}


  async getAutoEntryPause() { return this.autoEntryPause || { paused: false, changedAt: 0 }; }

  async setAutoEntryPause(paused) {
    if (paused !== (await this.getAutoEntryPause()).paused) {
      this.autoEntryPause = { paused, changedAt: Date.now() };
    }
    return this.getAutoEntryPause();
  }

  async getTradeMonitorSettings() { return this.tradeMonitorSettings || require('./admin-user-trade-service').defaults(); }
  async setTradeMonitorSettings(value) { this.tradeMonitorSettings=JSON.parse(JSON.stringify(value)); return value; }

  async getSystemSettings() {
    return {
      registrationEnabled: this.registrationEnabled !== false,
      updatedAt: this.registrationUpdatedAt || null
    };
  }

  async setRegistrationEnabled(enabled) {
    this.registrationEnabled = enabled === true;
    this.registrationUpdatedAt = new Date();
    return {
      registrationEnabled: this.registrationEnabled,
      updatedAt: this.registrationUpdatedAt
    };
  }

  async listRoleAccounts({ search, offset, limit, reservedEmail }) {
    const rows = [...this.usersById.values()].filter(user => ![OWNER_EMAIL, reservedEmail].includes(user.email.toLowerCase()) &&
      ['active', 'disabled'].includes(user.status) && [user.email, user.display_name].some(value => value.toLowerCase().includes(search)));
    return rows.sort((a, b) => a.display_name.toLowerCase().localeCompare(b.display_name.toLowerCase()) || a.id.localeCompare(b.id))
      .slice(offset, offset + limit).map(user => {
        const ref = [...this.referrersByCode.values()].find(item => item.user_id === user.id);
        return publicUser({ ...user, ib_code: ref?.code, ib_partner_access: ref?.active && ref.admin_access });
      });
  }

  async changeAccountRole(actor, id, input) {
    const { role, expectedRole, reservedEmail, ibCode } = input;
    const owner = this.usersById.get(actor.id);
    if (systemRole(owner) !== 'owner') throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
    const user = this.usersById.get(id);
    assertEditableAccount(user, expectedRole);
    if (reservedEmail && user.email.toLowerCase() === reservedEmail) {
      throw require('./auth-service').authError('FORBIDDEN', 'Akaun demo umum dilindungi.', 403);
    }
    const oldRole = user.role;
    if (role === oldRole) return { changed: false, role };
    const ib = [...this.referrersByCode.values()].find(ref => ref.user_id === id);
    assertIbCode(input, ib?.code);
    if (role === 'ib' && !ib) {
      if (this.referrersByCode.has(ibCode)) throw require('./auth-service').authError('IB_CODE_EXISTS', 'Kod IB ini sudah digunakan.', 409);
      this.referrersByCode.set(ibCode, { id: crypto.randomUUID(), code: ibCode,
        display_name: user.display_name, user_id: id, active: user.status === 'active', created_at: new Date() });
    } else if (ib && (role === 'ib' || oldRole === 'ib' || ib.admin_access)) {
      ib.active = role === 'ib' && user.status === 'active';
      ib.admin_access = false;
    }
    user.role = role;
    Access.roleChanged(user, oldRole);
    for (const [token, session] of this.sessions) if (session.userId === id) this.sessions.delete(token);
    const auditId = await this.beginAdminActivity(owner, `roles/${oldRole}/${role}`, user.email);
    await this.finishAdminActivity(auditId, 200);
    return { changed: true, role };
  }

  async setAdminIbAccess(actor, id, enabled) {
    const owner = this.usersById.get(actor.id);
    if (systemRole(owner) !== 'owner') throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
    const user = this.usersById.get(id);
    assertEditableAccount(user, 'admin');
    if (enabled && user.status !== 'active') throw require('./auth-service').authError('ADMIN_DISABLED', 'Aktifkan akaun System Admin dahulu.', 409);
    const referrer = [...this.referrersByCode.values()].find(item => item.user_id === id && item.code !== DEFAULT_IB_CODE);
    if (!referrer) throw require('./auth-service').authError('IB_PROFILE_NOT_FOUND', 'Akaun admin ini belum dipautkan kepada profil IB.', 404);
    referrer.active = referrer.admin_access = enabled;
    const auditId = await this.beginAdminActivity(owner, enabled ? 'admin/ib-access/grant' : 'admin/ib-access/revoke', user.email);
    await this.finishAdminActivity(auditId, 200);
    return { enabled, ibCode: referrer.code };
  }

  async listSystemAdmins() {
    return [...this.usersById.values()].filter(row => row.role === 'admin' && row.email.toLowerCase() !== OWNER_EMAIL)
      .sort((a, b) => a.email.localeCompare(b.email)).map(publicUser);
  }

  async beginAdminActivity(actor, action, target = null) {
    const id = this.systemAdminActivity.length + 1;
    this.systemAdminActivity.push({ id: String(id), actorEmail: actor.email, action, target, status: null, createdAt: new Date() });
    return id;
  }

  async finishAdminActivity(id, status) {
    this.systemAdminActivity[id - 1].status = status;
  }

  async listSystemAdminActivity(before = null) {
    return this.systemAdminActivity.slice(0, before ? Number(before) - 1 : undefined).reverse().slice(0, 51);
  }

  async changeSystemAdmin(actor, input) {
    const owner = this.usersById.get(actor.id);
    if (require('./system-owner').systemRole(owner) !== 'owner') throw require('./auth-service').authError('FORBIDDEN', 'System Owner sahaja.', 403);
    let row = input.passwordHash ? this.usersByEmail.get(input.email) : this.usersById.get(input.id);
    if (input.email === OWNER_EMAIL || row?.email.toLowerCase() === OWNER_EMAIL) return null;
    if (input.passwordHash) {
      if (row && (row.role !== 'admin' || row.status !== 'disabled')) return null;
      if (!row) {
        const created = await this.createUser({ ...input, role: 'admin' });
        row = this.usersById.get(created.id);
      }
      row.status = 'active';
      row.display_name = input.displayName;
      row.password_hash = input.passwordHash;
    } else {
      if (row?.role !== 'admin' || row.status !== 'active') return null;
      row.status = 'disabled';
      const ib = [...this.referrersByCode.values()].find(ref => ref.user_id === row.id && ref.admin_access);
      if (ib) ib.active = ib.admin_access = false;
    }
    for (const [token, session] of this.sessions) {
      if (session.userId === row.id) this.sessions.delete(token);
    }
    const auditId = await this.beginAdminActivity(actor, input.passwordHash ? 'admin/grant' : 'admin/revoke', row.email);
    await this.finishAdminActivity(auditId, 200);
    return publicUser(row);
  }

  async setUserRole(userId, role) {
    if (!USER_ROLES.includes(role)) throw new Error('Invalid user role');
    const row = this.usersById.get(userId);
    if (!row) return null;
    const oldRole=row.role;row.role = role;Access.roleChanged(row,oldRole);
    return { id: row.id, role };
  }


  async upsertPublicViewer({ displayName, email, passwordHash }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const existing = this.usersByEmail.get(normalizedEmail);
    if (existing && existing.role !== 'viewer') {
      const error = new Error('Public viewer email belongs to a non-viewer account');
      error.code = 'VIEWER_EMAIL_CONFLICT';
      throw error;
    }
    if (existing) {
      existing.display_name = displayName;
      existing.password_hash = passwordHash;
      existing.role = 'viewer';
      existing.status = 'active';
      existing.ic_number = null;
      existing.phone = null;
      existing.ib_referrer_id = null;
      existing.ib_code = null;
      existing.ib_name = null;
      return publicUser(existing);
    }
    return this.createUser({
      displayName,
      email: normalizedEmail,
      passwordHash,
      role: 'viewer'
    });
  }

  async getPromotionContact(code) {
    const ref = this.referrersByCode.get(code);
    if (!ref) return null;
    const user = this.usersById.get(ref.user_id);
    return { code: ref.code, displayName: ref.display_name, active: ref.active,
      userStatus: user?.status, phone: ref.whatsapp_phone ?? user?.phone ?? '' };
  }

  async setPromotionPhone(code, phone) {
    const ref = this.referrersByCode.get(code);
    if (!ref) return false;
    ref.whatsapp_phone = phone;
    return true;
  }

  async resolveReferrer(code, defaultCode = DEFAULT_IB_CODE) {
    const requestedCode = String(code || '').trim().toLowerCase();
    const desiredCode = requestedCode || defaultCode;
    const row = this.referrersByCode.get(desiredCode);
    const fallback = !row || row.active !== true;
    const selected = fallback ? this.referrersByCode.get(defaultCode) : row;
    if (!selected || selected.active !== true) return null;
    return {
      ...publicReferrer(selected, requestedCode),
      fallback: fallback || (!!requestedCode && requestedCode !== selected.code)
    };
  }

  async createIbReferrer({ code, displayName, userId = null }) {
    const existing = this.referrersByCode.get(code);
    const row = existing || {
      id: crypto.randomUUID(),
      code,
      created_at: new Date()
    };
    row.display_name = displayName;
    row.user_id = userId || row.user_id || null;
    row.active = true;
    this.referrersByCode.set(code, row);
    return publicReferrer(row);
  }

  async createUser({
    displayName, email, passwordHash, icNumber = null, phone = null,
    ibReferrerId = null, role = 'client', status = 'active'
  }) {
    if (this.usersByEmail.has(email)) {
      const error = new Error('Email already registered');
      error.code = 'EMAIL_EXISTS';
      throw error;
    }
    if (icNumber && this.usersByIc.has(icNumber)) {
      const error = new Error('IC already registered');
      error.code = 'IC_EXISTS';
      throw error;
    }
    if (!USER_ROLES.includes(role)) throw new Error('Invalid user role');
    const now = new Date();
    const referrer = [...this.referrersByCode.values()].find(item => item.id === ibReferrerId) || null;
    const row = {
      id: crypto.randomUUID(),
      display_name: displayName,
      email,
      password_hash: passwordHash,
      ic_number: icNumber || null,
      phone: phone || null,
      role,
      ib_referrer_id: ibReferrerId || null,
      ib_code: referrer?.code || null,
      ib_name: referrer?.display_name || null,
      status,
      created_at: now,
      last_login_at: null
    };
    if(row.role==='client'&&row.status==='active')Access.activate(row);
    this.usersByEmail.set(email, row);
    this.usersById.set(row.id, row);
    if (icNumber) this.usersByIc.set(icNumber, row);
    return publicUser(row);
  }

  async createIbAccount({ displayName, code, email, passwordHash, phone = null }) {
    if (this.usersByEmail.has(email)) {
      const error = new Error('Email already registered');
      error.code = 'EMAIL_EXISTS';
      throw error;
    }
    if (this.referrersByCode.has(code)) {
      const error = new Error('IB code already registered');
      error.code = 'IB_CODE_EXISTS';
      throw error;
    }
    const user = await this.createUser({
      displayName, email, passwordHash, phone, role: 'ib'
    });
    const referrer = await this.createIbReferrer({
      code, displayName, userId: user.id
    });
    return { user, referrer };
  }

  async setIbActive(referrerId, active) {
    const referrer = [...this.referrersByCode.values()].find(item => item.id === referrerId);
    if (!referrer || referrer.code === DEFAULT_IB_CODE || referrer.admin_access) return null;
    if (active && referrer.user_id && this.usersById.get(referrer.user_id)?.role !== 'ib') return null;
    referrer.active = active === true;
    if (referrer.user_id) {
      const user = this.usersById.get(referrer.user_id);
      if (user && user.role === 'ib') user.status = referrer.active ? 'active' : 'disabled';
    }
    return publicReferrer(referrer);
  }

  async adminOverview() {
    const ibs = await this.listIbReferrersWithCounts();
    const clients = await this.listClientsForAdmin({ limit: 12 });
    const allClients = [...this.usersById.values()].filter(row => row.role === 'client');
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      stats: {
        total_ibs: ibs.filter(item => item.code !== DEFAULT_IB_CODE).length,
        active_ibs: ibs.filter(item => item.code !== DEFAULT_IB_CODE && item.active).length,
        total_clients: allClients.length,
        active_clients: allClients.filter(item => Access.allowed(item)).length,
        today_clients: allClients.filter(item => new Date(item.created_at).getTime() >= today.getTime()).length
      },
      ibs,
      latestClients: clients
    };
  }

  async listIbReferrersWithCounts() {
    return [...this.referrersByCode.values()]
      .map(referrer => {
        const clientCount = [...this.usersById.values()]
          .filter(user => user.role === 'client' && user.ib_referrer_id === referrer.id).length;
        return adminReferrer({ ...referrer, client_count: clientCount });
      })
      .sort((a, b) => {
        if (a.code === DEFAULT_IB_CODE) return -1;
        if (b.code === DEFAULT_IB_CODE) return 1;
        return a.displayName.localeCompare(b.displayName);
      });
  }

  async listClientsForAdmin({ ibCode = '', limit = 200, offset = 0 } = {}) {
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    return [...this.usersById.values()]
      .filter(row => row.role === 'client' && (!ibCode || row.ib_code === ibCode))
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(Math.max(0, Math.floor(Number(offset) || 0)), Math.max(0, Math.floor(Number(offset) || 0)) + safeLimit)
      .map(publicClient);
  }

  async ibOverview(userId) {
    const referrer = [...this.referrersByCode.values()].find(item => item.user_id === userId);
    if (!referrer) return null;
    const clients = await this.listClientsForIb(userId);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return {
      referrer: publicReferrer(referrer),
      stats: {
        total_clients: clients.length,
        active_clients: clients.filter(item => Access.allowed(item)).length,
        today_clients: clients.filter(item => new Date(item.createdAt).getTime() >= today.getTime()).length
      },
      clients
    };
  }

  async listClientsForIb(userId, { limit = 200, offset = 0 } = {}) {
    const referrer = [...this.referrersByCode.values()].find(item => item.user_id === userId);
    if (!referrer?.active) return [];
    const safeLimit = Math.min(500, Math.max(1, Number(limit) || 200));
    return [...this.usersById.values()]
      .filter(row => row.role === 'client' && row.ib_referrer_id === referrer.id)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(Math.max(0, Math.floor(Number(offset) || 0)), Math.max(0, Math.floor(Number(offset) || 0)) + safeLimit)
      .map(publicClient);
  }


  async listRegistrations({status = 'pending', offset = 0, limit = 50} = {}) {
    const rows = [...this.usersById.values()].filter(r => r.role === 'client' &&
      (['pending','rejected'].includes(r.status) || r.registration_decision) &&
      (status === 'all' || (status === 'pending' ? r.status === 'pending' : r.registration_decision === status)))
      .sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)||a.id.localeCompare(b.id));
    return {registrations: rows.slice(offset, offset+limit).map(registrationView), total: rows.length, offset, limit};
  }

  async reviewRegistration(clientId, adminId, decision, reason) {
    const row = this.usersById.get(clientId);
    if (!row || row.role !== 'client' || row.status !== 'pending') return null;
    row.status = decision === 'approve' ? 'active' : 'rejected';
    if(decision==='approve')Access.activate(row);
    row.registration_decision = decision === 'approve' ? 'approved' : 'rejected';
    row.registration_reviewed_at = new Date(); row.registration_reviewed_by = adminId; row.registration_reason = reason;
    return registrationView(row);
  }

  async renewClientAccessForAdmin(clientId,adminId=null) {
    const row=this.usersById.get(clientId);
    if(!row||row.role!=='client'||!['active','disabled'].includes(row.status))return null;
    row.status='active';Access.activate(row);
    this.accessRenewals||=[];this.accessRenewals.push({userId:clientId,adminId,...Access.fields(row)});
    for(const [key,session] of this.sessions)if(session.userId===clientId)this.sessions.delete(key);
    return publicClient(row);
  }

  async setClientActiveForAdmin(clientId, active, adminId=null) {
    if(active===true)return this.renewClientAccessForAdmin(clientId,adminId);
    const row = this.usersById.get(clientId);
    if (!row || row.role !== 'client' || !['active','disabled'].includes(row.status)) return null;
    row.status = active === true ? 'active' : 'disabled';
    return publicClient(row);
  }


  async reassignClientForAdmin(clientId, ibCode) {
    const row = this.usersById.get(clientId);
    const referrer = this.referrersByCode.get(String(ibCode || '').trim().toLowerCase());
    if (!row || row.role !== 'client' || !referrer) {
      return { client: null, referrer: referrer ? publicReferrer(referrer) : null };
    }
    row.ib_referrer_id = referrer.id;
    row.ib_code = referrer.code;
    row.ib_name = referrer.display_name;
    return {
      client: publicClient(row),
      referrer: publicReferrer(referrer)
    };
  }

  async promoteClientToIbForAdmin(clientId, { code, displayName = '' }) {
    const row = this.usersById.get(clientId);
    if (!row || row.role !== 'client') return null;
    if (this.referrersByCode.has(code)) {
      const error = new Error('IB code already registered');
      error.code = 'IB_CODE_EXISTS';
      throw error;
    }
    row.role = 'ib';Access.roleChanged(row,'client');
    row.status = 'active';
    row.ib_referrer_id = null;
    row.ib_code = null;
    row.ib_name = null;
    const referrer = {
      id: crypto.randomUUID(),
      code,
      display_name: displayName || row.display_name,
      user_id: row.id,
      active: true,
      created_at: new Date()
    };
    this.referrersByCode.set(code, referrer);
    return {
      user: publicUser(row),
      referrer: publicReferrer(referrer)
    };
  }

  async setClientActiveForIb(ibUserId, clientId, active) {
    const referrer = [...this.referrersByCode.values()].find(item => item.user_id === ibUserId);
    const row = this.usersById.get(clientId);
    if (!referrer?.active || !row || row.role !== 'client' || row.ib_referrer_id !== referrer.id || !['active','disabled'].includes(row.status)) return null;
    if(active===true&&Access.expired(row))return null;
    row.status = active === true ? 'active' : 'disabled';
    return publicClient(row);
  }


  async getIbDetailForAdmin(code) {
    const referrer = this.referrersByCode.get(String(code || '').trim().toLowerCase());
    if (!referrer) return null;
    const clients = await this.listClientsForAdmin({ ibCode: referrer.code, limit: 500 });
    return {
      referrer: adminReferrer({
        ...referrer,
        client_count: clients.length
      }),
      clients
    };
  }

  async getClientForAdmin(clientId) {
    const row = this.usersById.get(clientId);
    if (!row || row.role !== 'client') return null;
    return detailedClient(row);
  }

  async getClientForIb(ibUserId, clientId) {
    const referrer = [...this.referrersByCode.values()].find(item => item.user_id === ibUserId);
    const row = this.usersById.get(clientId);
    if (!referrer?.active || !row || row.role !== 'client' || row.ib_referrer_id !== referrer.id) return null;
    return publicClient(row);
  }

  async getOwnClientProfile(userId) {
    return this.getClientForAdmin(userId);
  }

  async updateOwnClientProfile(userId, { displayName, email, phone, icNumber }) {
    const row = this.usersById.get(userId);
    if (!row || row.role !== 'client' || row.status !== 'active') return null;
    const emailOwner = this.usersByEmail.get(email);
    if (emailOwner && emailOwner.id !== userId) {
      const error = new Error('Email already registered');
      error.code = 'EMAIL_EXISTS';
      throw error;
    }
    const icOwner = this.usersByIc.get(icNumber);
    if (icOwner && icOwner.id !== userId) {
      const error = new Error('IC already registered');
      error.code = 'IC_EXISTS';
      throw error;
    }
    if (row.email !== email) {
      this.usersByEmail.delete(row.email);
      this.usersByEmail.set(email, row);
    }
    if (row.ic_number && row.ic_number !== icNumber) this.usersByIc.delete(row.ic_number);
    row.display_name = displayName;
    row.email = email;
    row.phone = phone;
    row.ic_number = icNumber || null;
    if (icNumber) this.usersByIc.set(icNumber, row);
    return detailedClient(row);
  }

  async updateClientProfileForAdmin(clientId, { displayName, email, phone, icNumber }) {
    const row = this.usersById.get(clientId);
    if (!row || row.role !== 'client') return null;
    const emailOwner = this.usersByEmail.get(email);
    if (emailOwner && emailOwner.id !== clientId) {
      const error = new Error('Email already registered');
      error.code = 'EMAIL_EXISTS';
      throw error;
    }
    const icOwner = this.usersByIc.get(icNumber);
    if (icOwner && icOwner.id !== clientId) {
      const error = new Error('IC already registered');
      error.code = 'IC_EXISTS';
      throw error;
    }
    if (row.email !== email) {
      this.usersByEmail.delete(row.email);
      this.usersByEmail.set(email, row);
    }
    if (row.ic_number && row.ic_number !== icNumber) this.usersByIc.delete(row.ic_number);
    row.display_name = displayName;
    row.email = email;
    row.phone = phone;
    row.ic_number = icNumber || null;
    if (icNumber) this.usersByIc.set(icNumber, row);
    return detailedClient(row);
  }

  async updatePasswordForUser(userId, passwordHash, requiredRole = null, ibUserId = null) {
    const row = this.usersById.get(userId);
    if (!row || (requiredRole && row.role !== requiredRole)) return false;
    if (ibUserId) {
      const actor = this.usersById.get(ibUserId);
      const ref = [...this.referrersByCode.values()].find(item => item.id === row.ib_referrer_id && item.user_id === ibUserId);
      if (row.role !== 'client' || !['active','disabled'].includes(row.status) || !ref?.active ||
          actor?.status !== 'active' || (actor.role !== 'ib' && !(actor.role === 'admin' && ref.admin_access))) return false;
    }
    row.password_hash = passwordHash;
    for (const [tokenHash, session] of this.sessions) {
      if (session.userId === userId) this.sessions.delete(tokenHash);
    }
    return true;
  }

  async findUserForLogin(email) {
    return this.usersByEmail.get(email) || null;
  }

  async findUserByIdForLogin(userId) {
    return this.usersById.get(userId) || null;
  }

  async markLogin(userId) {
    const user = this.usersById.get(userId);
    if (user) user.last_login_at = new Date();
  }

  async createSession({ userId, tokenHash, expiresAt, expectedRole, expectedPasswordHash }) {
    const user = this.usersById.get(userId);
    if (expectedRole && (!user || user.role !== expectedRole || user.password_hash !== expectedPasswordHash || user.status !== 'active')) return false;
    this.sessions.set(tokenHash, {
      sessionId: crypto.randomUUID(),
      userId,
      expiresAt: new Date(expiresAt)
    });
  }

  async findSession(tokenHash) {
    const session = this.sessions.get(tokenHash);
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      this.sessions.delete(tokenHash);
      return null;
    }
    const user = this.usersById.get(session.userId);
    if (!Access.allowed(user)) return null;
    return {
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      user: publicUser({ ...user, ib_partner_access: user.role === 'admin' &&
        [...this.referrersByCode.values()].some(ref => ref.user_id === user.id && ref.active && ref.admin_access) })
    };
  }

  async deleteSession(tokenHash) {
    this.sessions.delete(tokenHash);
  }

  async deleteExpiredSessions() {
    for (const [tokenHash, session] of this.sessions) {
      if (session.expiresAt.getTime() <= Date.now()) this.sessions.delete(tokenHash);
    }
  }

  async close() {}
}

function createAuthStore(options = {}) {
  if (options.databaseUrl) return new PostgresAuthStore(options.databaseUrl);
  if (options.allowMemory) return new MemoryAuthStore();
  throw new Error('DATABASE_URL is required when ZenCore authentication is enabled.');
}

module.exports = {
  DEFAULT_IB_CODE,
  DEFAULT_IB_NAME,
  USER_ROLES,
  PostgresAuthStore,
  MemoryAuthStore,
  createAuthStore,
  publicUser,
  publicReferrer,
  publicClient,
  detailedClient
};
